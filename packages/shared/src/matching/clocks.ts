import type { Field } from '../model/fields.ts';
import { dayOf, zoned } from './days.ts';
import { ownZoneOf } from './zones.ts';

/** Moments whose zone nobody has chosen: they move on the clock when the base gets another zone. The results of formulas always name one. */
export const followsBase = (field: Field): boolean => (field.type === 'dateTime' || field.type === 'createdTime' || field.type === 'modifiedTime') && ownZoneOf(field) === null;
/** Fields that show a time of the day. */
export const isTime = (field: Field): boolean => field.type === 'dateTime' || ((field.type === 'createdTime' || field.type === 'modifiedTime') && field.options.withTime)
  || ((field.type === 'formula' || field.type === 'rollup') && field.options.result === 'dateTime');

/** What counts for zones that are asked about: what happened to clocks long ago makes no difference to anybody's plans. */
const [FROM, UNTIL] = [Date.UTC(2020, 0, 1), Date.UTC(2040, 0, 1)];
const kept = new Map<string, string>();
function changesOf(zone: string): string {
  const known = kept.get(zone);
  if (known !== undefined) return known;
  const first = zoned(FROM, zone);
  const changes = [first.offset];
  for (let next = first.getTimeZoneTransition('next'); next && next.epochMilliseconds < UNTIL; next = next.getTimeZoneTransition('next')) changes.push(`${next.epochMilliseconds}${next.offset}`);
  const text = changes.join(' ');
  kept.set(zone, text);
  return text;
}
/** Whether clocks in both zones always show the same, such as in Berlin and Paris. Then no time looks shifted. */
export const sameClocks = (one: string, other: string): boolean => one === other || changesOf(one) === changesOf(other);
/** Whether somebody should say in which zone the copy of this field is shown. `source`, `copy`: the zones of the two bases. */
export const asksForZone = (field: Field, source: string, copy: string): boolean => followsBase(field) && isTime(field) && !sameClocks(source, copy);

interface ZoneExample { /** In the first zone. */ day: string; isToday: boolean; from: string; to: string; /** The day in the second zone: the one before, the same or the next. */ shift: -1 | 0 | 1 }
const clockOf = (at: Temporal.ZonedDateTime): string => at.toPlainTime().toString({ smallestUnit: 'minute' });
/** Two in the afternoon in one zone, and what clocks show in another one then. On a day on which they differ. null: they don't within a year. */
export function zoneExample(one: string, other: string, nowMs: number): ZoneExample | null {
  const today = Temporal.PlainDate.from(dayOf(nowMs, one));
  for (let months = 0; months <= 12; months += 1) {
    const at = today.add({ months }).toZonedDateTime({ timeZone: one, plainTime: '14:00' });
    const there = at.withTimeZone(other);
    if (there.offset === at.offset) continue;
    return { day: at.toPlainDate().toString(), isToday: months === 0, from: clockOf(at), to: clockOf(there), shift: Temporal.PlainDate.compare(there.toPlainDate(), at.toPlainDate()) as -1 | 0 | 1 };
  }
  return null;
}
