import { phrase, scheduleSchema } from '@sharetable/shared';
import type { Schedule } from '@sharetable/shared';
import { at, listAt, numberAt, textAt } from '../loose.ts';
import { NoCounterpart } from './names.ts';
import { fixedIn } from './values.ts';

const CRON = /^(\S+) (\S+) (\S+) (\S+) (\S+)$/;
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const unknown = (): never => { throw new NoCounterpart(phrase('This program can’t read when it ran')); };

/** When an automation runs by the clock. There it is a line of five fields, or a unit and a number. Anything else is refused, so that nothing runs at a time that nobody chose. */
export function scheduleOf(inputs: unknown, { timeZone, now }: { timeZone: string; now: string }): Schedule {
  const zone = [textAt(inputs, 'timeZone'), textAt(inputs, 'timezone'), textAt(inputs, 'schedule', 'timeZone')].find((one) => one !== undefined && one !== 'client') ?? timeZone;
  const start = instant(fixedIn(at(inputs, 'startTime')) ?? fixedIn(at(inputs, 'start')) ?? fixedIn(at(inputs, 'schedule', 'startTime'))) ?? now;
  const line = [at(inputs, 'cron'), at(inputs, 'cronExpression'), at(inputs, 'expression'), at(inputs, 'schedule')].map((one) => fixedIn(one)).find((one) => typeof one === 'string');
  const made = typeof line === 'string' ? ofLine(line, start, zone) : ofUnit(at(inputs, 'schedule') ?? inputs, start, zone);
  const parsed = scheduleSchema.safeParse(made);
  return parsed.success ? parsed.data : unknown();
}
const instant = (value: unknown): string | null => { const time = typeof value === 'string' ? Date.parse(value) : Number.NaN; return Number.isNaN(time) ? null : new Date(time).toISOString(); };

/** `1,3-5` as numbers. null: every one. */
function numbers(part: string, least: number, most: number): number[] | null {
  if (part === '*') return null;
  return part.split(',').flatMap((one) => {
    const [, from, to] = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(one) ?? unknown();
    const [first, last] = [Number(from), Number(to ?? from)];
    if (first < least || last > most || last < first) return unknown();
    return Array.from({ length: last - first + 1 }, (_, index) => first + index);
  });
}
const stepIn = (part: string): number | null => { const found = /^(?:\*|0)\/(\d{1,2})$/.exec(part); return found ? Number(found[1]) : null; };
function ofLine(line: string, start: string, timeZone: string): object {
  const [, minutes = '', hours = '', days = '', months = '', weekdays = ''] = CRON.exec(line.trim()) ?? unknown();
  if (months !== '*') return unknown();
  const isEveryDay = days === '*' && weekdays === '*';
  const minuteStep = stepIn(minutes);
  // The clock of ours counts from the start, so only steps that fit into an hour or a day are the same.
  if (isEveryDay && hours === '*' && (minuteStep !== null || minutes === '*')) return minuteStep !== 0 && 60 % (minuteStep ?? 1) === 0 ? { every: 'minutes', step: minuteStep ?? 1, start: onTheHour(start) } : unknown();
  const minute = numbers(minutes, 0, 59) ?? unknown();
  if (isEveryDay && hours === '*' && minute.length === 1) return { every: 'hours', step: 1, start: atMinute(start, minute[0] ?? 0) };
  const hourStep = hours === '*' ? 1 : stepIn(hours);
  const hour = hourStep === null ? numbers(hours, 0, 23) ?? unknown() : hourStep === 0 ? unknown() : Array.from({ length: Math.ceil(24 / hourStep) }, (_, index) => index * hourStep);
  const times = hour.flatMap((one) => minute.map((other) => ({ hour: one, minute: other })));
  if (isEveryDay) return { every: 'days', step: 1, start, times, timeZone };
  if (days === '*') return { every: 'weeks', step: 1, start, times, timeZone, weekdays: [...new Set((numbers(weekdays, 0, 7) ?? unknown()).map((day) => day % 7))] };
  return weekdays === '*' ? { every: 'months', step: 1, start, times, timeZone, days: numbers(days, 1, 31) } : unknown();
}
const onTheHour = (start: string): string => new Date(Math.floor(Date.parse(start) / 86_400_000) * 86_400_000).toISOString();
const atMinute = (start: string, minute: number): string => new Date(Math.floor(Date.parse(start) / 86_400_000) * 86_400_000 + minute * 60_000).toISOString();

function ofUnit(inputs: unknown, start: string, timeZone: string): object {
  const unit = [textAt(inputs, 'frequency'), textAt(inputs, 'unit'), textAt(inputs, 'intervalType'), textAt(inputs, 'every'), textAt(inputs, 'type')].find((one) => one !== undefined)?.toLowerCase() ?? '';
  const step = [numberAt(inputs, 'interval'), numberAt(inputs, 'step'), numberAt(inputs, 'intervalCount')].find((one) => one !== undefined) ?? 1;
  const [hour, minute] = [numberAt(inputs, 'hour'), numberAt(inputs, 'minute') ?? 0];
  const own = Temporal.Instant.from(start).toZonedDateTimeISO(timeZone);
  const times = [hour === undefined ? { hour: own.hour, minute: own.minute } : { hour, minute }];
  if (/^(minutes?|minutely)$/.test(unit)) return { every: 'minutes', step, start };
  if (/^(hours?|hourly)$/.test(unit)) return { every: 'hours', step, start };
  if (/^(days?|daily)$/.test(unit)) return { every: 'days', step, start, times, timeZone };
  if (/^(weeks?|weekly)$/.test(unit)) {
    const named = [...listAt(inputs, 'weekdays'), ...listAt(inputs, 'daysOfWeek')].map((day) => (typeof day === 'string' ? DAYS.indexOf(day.toLowerCase()) : day));
    return { every: 'weeks', step, start, times, timeZone, weekdays: named.length > 0 ? named : [own.dayOfWeek % 7] };
  }
  if (/^(months?|monthly)$/.test(unit)) { const named = listAt(inputs, 'daysOfMonth'); return { every: 'months', step, start, times, timeZone, days: named.length > 0 ? named : [own.day] }; }
  return unknown();
}
