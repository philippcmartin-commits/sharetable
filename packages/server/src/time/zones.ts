import { addToDay, dayOf, startOfDay } from '@sharetable/shared';

/** Days and time zones, as the browser reads them too. Here is only what the server needs besides. */
export { dayOf, startOfDay, zoned } from '@sharetable/shared';
/** The next midnight in the zone, for checks that run once a day. */
export const nextMidnight = (ms: number, timeZone: string): number => startOfDay(addToDay(dayOf(ms, timeZone), { days: 1 }), timeZone);
/** The next time the clocks in the zone show this full hour. Not simply 24 hours later: a day in which the clocks change has 23 or 25. */
export function nextAtHour(ms: number, hour: number, timeZone: string): number {
  const at = (day: string): number => Temporal.PlainDate.from(day).toZonedDateTime({ timeZone, plainTime: Temporal.PlainTime.from({ hour }) }).epochMilliseconds;
  const today = dayOf(ms, timeZone);
  return at(today) > ms ? at(today) : at(addToDay(today, { days: 1 }));
}
