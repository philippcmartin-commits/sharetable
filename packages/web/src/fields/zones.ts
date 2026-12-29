import { isTime, sameClocks, t, zoneExample, zoneOf } from '@toastable/shared';
import type { BaseDescription, Field, FieldDescription } from '@toastable/shared';
import type { Sign } from '../syncs/signs.ts';
import { dayText } from './format.ts';
import { lookOf } from './look.ts';
import { clockOf, placeOf } from './moments.ts';

/** What clocks show there at this moment. */
export function nowText(zone: string, nowMs = Date.now()): string {
  const now = clockOf(new Date(nowMs).toISOString(), zone);
  return now ? t('Now it is {time} there, on {day}.', { time: now.time, day: dayText(now.day, 'local') }) : '';
}
/** The zone in which this field shows times, if clocks there show something else than in the base. */
export function otherZoneOf(field: FieldDescription, base: Pick<BaseDescription, 'timeZone'>): string | null {
  if (!isTime(field)) return null;
  const zone = zoneOf(field, base);
  return sameClocks(zone, base.timeZone) ? null : zone;
}
/** Beside the name of a field. */
export function zoneSign(field: FieldDescription, base: Pick<BaseDescription, 'timeZone'>): Sign | null {
  const zone = otherZoneOf(field, base);
  return zone === null ? null : { icon: 'clock', words: t('Shows times in {place}, not in {base} as the base', { place: placeOf(zone), base: placeOf(base.timeZone) }) };
}
/** "14:00 in Berlin is 08:00 in New York." Empty if clocks there never differ. */
export function exampleText(one: string, other: string, nowMs = Date.now()): string {
  const found = zoneExample(one, other, nowMs);
  if (!found) return '';
  const values = { from: found.from, one: placeOf(one), to: found.to, other: placeOf(other) };
  const text = found.shift === 1 ? t('{from} in {one} is {to} on the next day in {other}.', values) : found.shift === -1 ? t('{from} in {one} is {to} on the day before in {other}.', values)
    : t('{from} in {one} is {to} in {other}.', values);
  return found.isToday ? text : `${t('Not today, but for example on {day}:', { day: dayText(found.day, 'local') })} ${text}`;
}
/** In which zone the days of this field begin. Values without a time have none, so there the base decides what "today" is. */
export function dayZoneOf(field: Field & Pick<FieldDescription, 'shows'>, base: Pick<BaseDescription, 'timeZone' | 'tables'>): string {
  const look = lookOf(field, base);
  return ((look.as === 'date' || look.as === 'dateTime') && look.timeZone) || base.timeZone;
}
