import { list, locale, t, tCount } from '@sharetable/shared';
import type { Schedule } from '@sharetable/shared';
import { clockOf, momentOf } from '../../../fields/moments.ts';

type Every = Schedule['every'];
type Clock = { hour: number; minute: number };
type OnCalendar = Extract<Schedule, { every: 'days' | 'weeks' | 'months' }>;
export const EVERY: readonly (readonly [Every, string])[] = [
  ['minutes', t('Every few minutes')], ['hours', t('Every few hours')], ['days', t('Every day, or every few days')], ['weeks', t('On certain days of the week')], ['months', t('On certain days of the month')], ['once', t('Only once')],
];
/** The largest step the server takes. */
export const MOST_STEP: Readonly<Record<Exclude<Every, 'once'>, number>> = { minutes: 1440, hours: 24, days: 31, weeks: 12, months: 12 };
/** Monday first, as the numbers of the server: 0 is Sunday. */
export const WEEKDAYS: readonly (readonly [number, string])[] = [[1, t('Monday')], [2, t('Tuesday')], [3, t('Wednesday')], [4, t('Thursday')], [5, t('Friday')], [6, t('Saturday')], [0, t('Sunday')]];

const HOUR = 3_600_000;
const midnight = (now: number, zone: string): string | null => { const clock = clockOf(new Date(now).toISOString(), zone); return clock && momentOf(clock.day, '00:00', zone); };
export const isOnCalendar = (schedule: Schedule): schedule is OnCalendar => 'times' in schedule;
/** Another kind of schedule. Times, zone and start stay where the new kind has them. */
export function newSchedule(every: Every, before: Schedule | null, now: number, timeZone: string): Schedule {
  if (before?.every === every) return before;
  const nextHour = new Date(Math.ceil((now + 1) / HOUR) * HOUR).toISOString();
  const zone = before && isOnCalendar(before) ? before.timeZone : timeZone;
  const start = before ? (before.every === 'once' ? before.at : before.start) : midnight(now, zone) ?? nextHour;
  const times = before && isOnCalendar(before) ? before.times : [{ hour: 9, minute: 0 }];
  switch (every) {
    case 'minutes': return { every, step: 15, start: before ? start : nextHour };
    case 'hours': return { every, step: 1, start: before ? start : nextHour };
    case 'days': return { every, step: 1, start, times, timeZone: zone };
    case 'weeks': return { every, step: 1, start, times, timeZone: zone, weekdays: [1, 2, 3, 4, 5] };
    case 'months': return { every, step: 1, start, times, timeZone: zone, days: [1] };
    // Later than now, or it would never run.
    case 'once': return { every, at: Date.parse(start) > now ? start : nextHour };
  }
}
const two = (value: number): string => String(value).padStart(2, '0');
export const clockText = ({ hour, minute }: Clock): string => `${two(hour)}:${two(minute)}`;
export function clockFrom(text: string): Clock | null {
  const [, hour, minute] = /^(\d{1,2}):(\d{2})/.exec(text) ?? [];
  return hour === undefined || minute === undefined || Number(hour) > 23 || Number(minute) > 59 ? null : { hour: Number(hour), minute: Number(minute) };
}
/** In order and each only once. */
export const sortedClocks = (times: readonly Clock[]): Clock[] => [...new Map(times.map((one) => [clockText(one), one])).values()].toSorted((a, b) => a.hour - b.hour || a.minute - b.minute);

/** "1st", "2nd", by the rules of the language. */
function nth(number: number): string {
  switch (new Intl.PluralRules(locale(), { type: 'ordinal' }).select(number)) {
    case 'one': return t('{number}st', { number });
    case 'two': return t('{number}nd', { number });
    case 'few': return t('{number}rd', { number });
    default: return t('{number}th', { number });
  }
}
export const dayText = (day: number): string => (day === -1 ? t('last day') : day < 0 ? t('{nth} last day', { nth: nth(-day) }) : nth(day));
/** The same behind "on the". */
const dayInSentence = (day: number): string =>
  (day === -1 ? t('last day|on the') : day < 0 ? t('{nth} last day|on the', { nth: nth(-day) }) : t('{nth}|on the', { nth: nth(day) }));
const isWeekdays = (days: readonly number[]): boolean => days.toSorted().join() === '1,2,3,4,5';
/** The schedule as a sentence, for the card. */
export function scheduleText(schedule: Schedule, timeZone: string): string {
  switch (schedule.every) {
    case 'minutes': return tCount(schedule.step, 'Every minute', 'Every {count} minutes');
    case 'hours': return tCount(schedule.step, 'Every hour', 'Every {count} hours');
    case 'once': { const clock = clockOf(schedule.at, timeZone); return clock ? t('Once on {day} at {time}', { day: clock.day, time: clock.time }) : t('Once'); }
    default: {
      const times = list(schedule.times.map(clockText));
      if (schedule.every === 'days') return t('{every} at {times}', { every: tCount(schedule.step, 'Every day', 'Every {count} days'), times });
      if (schedule.every === 'months') {
        const days = list(schedule.days.toSorted((a, b) => (a < 0 ? 100 + a : a) - (b < 0 ? 100 + b : b)).map(dayInSentence));
        return t('{every} on the {days} at {times}', { every: tCount(schedule.step, 'Every month', 'Every {count} months'), days, times });
      }
      const every = tCount(schedule.step, 'Every week', 'Every {count} weeks');
      if (isWeekdays(schedule.weekdays)) return t('{every} on weekdays at {times}', { every, times });
      return t('{every} on {days} at {times}', { every, days: list(WEEKDAYS.filter(([day]) => schedule.weekdays.includes(day)).map(([, name]) => name)), times });
    }
  }
}
