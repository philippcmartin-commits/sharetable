import type { Schedule } from '@sharetable/shared';
import { zoned } from '../../time/zones.ts';

type Calendar = Extract<Schedule, { every: 'days' | 'weeks' | 'months' }>;
type Day = Temporal.PlainDate;
const INTERVALS = { minutes: 60_000, hours: 3_600_000 };
/** The longest way to a day that exists is from one 29 February to the next, which can be 8 periods of 12 months. After these there is none. */
const MAX_PERIODS = 24;
/** Stored times are compared as text, and that works for years with four digits. */
const LAST_MS = Date.UTC(9999, 11, 31);

/** The first time after `afterMs`, never before the start of the schedule. null: it has no more. */
export function nextTime(schedule: Schedule, afterMs: number): number | null {
  const next = schedule.every === 'once' ? Date.parse(schedule.at) : schedule.every === 'minutes' || schedule.every === 'hours' ? nextInterval(schedule, afterMs) : nextOnCalendar(schedule, afterMs);
  return next !== null && next > afterMs && next <= LAST_MS ? next : null;
}

/** For the preview. Fewer than `count` when the schedule ends before. */
export function nextTimes(schedule: Schedule, afterMs: number, count: number): number[] {
  const times: number[] = [];
  for (let next = nextTime(schedule, afterMs); next !== null && times.length < count; next = nextTime(schedule, next)) times.push(next);
  return times;
}

/** The last time up to `untilMs`, or `knownMs` if none came after it. Halves the span, because a year can have half a million times. */
export function lastTime(schedule: Schedule, knownMs: number, untilMs: number): number {
  let [last, end] = [knownMs, untilMs];
  while (last < end) {
    const middle = Math.floor((last + end) / 2);
    const next = nextTime(schedule, middle);
    if (next !== null && next <= untilMs) last = next; else end = middle;
  }
  return last;
}

function nextInterval({ every, step, start }: Extract<Schedule, { every: 'minutes' | 'hours' }>, afterMs: number): number {
  const startMs = Date.parse(start);
  const length = step * INTERVALS[every];
  return afterMs < startMs ? startMs : startMs + (Math.floor((afterMs - startMs) / length) + 1) * length;
}

function nextOnCalendar(schedule: Calendar, afterMs: number): number | null {
  const { start, step, timeZone } = schedule;
  const fromMs = Math.max(afterMs, Date.parse(start) - 1);
  const first = zoned(Date.parse(start), timeZone).toPlainDate();
  const today = zoned(fromMs, timeZone).toPlainDate();
  const clocks = schedule.times.toSorted((a, b) => a.hour - b.hour || a.minute - b.minute);
  const current = Math.max(0, Math.floor(periodsBetween(schedule.every, first, today) / step));
  for (let period = current; period < current + MAX_PERIODS; period += 1) {
    for (const day of daysIn(schedule, first, period * step).toSorted(Temporal.PlainDate.compare)) {
      if (Temporal.PlainDate.compare(day, today) < 0) continue;
      for (const clock of clocks) {
        const ms = momentOf(day, clock, timeZone);
        if (ms > fromMs) return ms;
      }
    }
  }
  return null;
}

const mondayOf = (day: Day): Day => day.subtract({ days: day.dayOfWeek - 1 });
function periodsBetween(every: Calendar['every'], first: Day, day: Day): number {
  if (every === 'days') return first.until(day).days;
  if (every === 'weeks') return mondayOf(first).until(mondayOf(day)).days / 7;
  return (day.year - first.year) * 12 + day.month - first.month;
}
/** The days of the schedule in the day, week or month that comes `later` after the first one. */
function daysIn(schedule: Calendar, first: Day, later: number): Day[] {
  if (schedule.every === 'days') return [first.add({ days: later })];
  if (schedule.every === 'weeks') {
    const monday = mondayOf(first).add({ weeks: later });
    return schedule.weekdays.map((weekday) => monday.add({ days: (weekday + 6) % 7 }));
  }
  const month = first.with({ day: 1 }).add({ months: later });
  const { daysInMonth } = month;
  return schedule.days.map((day) => (day < 0 ? daysInMonth + 1 + day : day)).filter((day) => day >= 1 && day <= daysInMonth).map((day) => month.with({ day }));
}
/** When the clocks first show this time. If they jump over it: the moment after the jump. Temporal alone would add the length of the jump. */
function momentOf(day: Day, clock: { hour: number; minute: number }, timeZone: string): number {
  const wanted = day.toPlainDateTime(clock);
  const shown = wanted.toZonedDateTime(timeZone, { disambiguation: 'earlier' });
  return (shown.toPlainDateTime().equals(wanted) ? shown : shown.getTimeZoneTransition('next') ?? shown).epochMilliseconds;
}
