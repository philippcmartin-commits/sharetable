import type { BaseDescription, FieldDescription, ReadCell } from '@sharetable/shared';
import { itemsOf, lookOf } from '../../fields/look.ts';
import { momentOf } from '../../fields/moments.ts';
import { dayOf, isoOf } from './days.ts';
import type { Day } from './days.ts';

/** A field with dates. `timeZone`: its values are moments, and this says on which day they are. null: they are days without a time. */
export interface DateField { field: FieldDescription; timeZone: string | null; hasTime: boolean; hour12: boolean }
export interface Dated { start: DateField; end: DateField | null }
/**
 * The days that a record covers, both included. `open`: it has no end, so it covers one day. `reversed`: its end is before its start, so it is
 * shown on the day of the start. An end at midnight belongs to the day before, because nothing of the new day is covered.
 */
export interface Span { first: Day; last: Day; state: 'whole' | 'open' | 'reversed'; start: string; end: string | null }

function dateFieldOf(field: FieldDescription, base: Pick<BaseDescription, 'timeZone' | 'tables'>): DateField {
  const look = lookOf(field, base);
  if (look.as === 'dateTime') return { field, timeZone: look.timeZone, hasTime: true, hour12: look.hour12 };
  return { field, timeZone: (look.as === 'date' && look.timeZone) || null, hasTime: false, hour12: false };
}
export function datedBy(config: { startFieldId: string; endFieldId: string | null }, fields: readonly FieldDescription[], base: Pick<BaseDescription, 'timeZone' | 'tables'>): Dated | null {
  const find = (id: string | null) => fields.find((field) => field.id === id);
  const [start, end] = [find(config.startFieldId), find(config.endFieldId)];
  return start ? { start: dateFieldOf(start, base), end: end ? dateFieldOf(end, base) : null } : null;
}

interface At { day: Day; /** Exactly at the first moment of the day. */ isMidnight: boolean; /** Only of moments. */ ms: number | null }
/** Finding the day of a moment is slow, and a month can have thousands of them. */
const kept = new Map<string, At | null>();
function placeOf(value: string, timeZone: string | null): At | null {
  const key = `${timeZone ?? ''} ${value}`;
  const old = kept.get(key);
  if (old !== undefined) return old;
  if (kept.size > 50_000) kept.clear();
  let at: At | null = null;
  try {
    if (value.length <= 10 || timeZone === null) at = { day: dayOf(value.slice(0, 10)), isMidnight: false, ms: null };
    else {
      const zoned = Temporal.Instant.from(value).toZonedDateTimeISO(timeZone);
      at = { day: dayOf(zoned.toPlainDate()), isMidnight: zoned.equals(zoned.startOfDay()), ms: zoned.epochMilliseconds };
    }
  } catch { /* No date, so the record has none. */ }
  kept.set(key, at);
  return at;
}
const textIn = (cell: unknown): string | null => { const [first] = itemsOf(cell as ReadCell | undefined); return typeof first === 'string' ? first : null; };

/** null: the record has no start, so it has no place. */
export function spanOf(fields: Readonly<Record<string, unknown>>, { start, end }: Dated): Span | null {
  const from = textIn(fields[start.field.id]);
  const first = from === null ? null : placeOf(from, start.timeZone);
  if (from === null || !first) return null;
  const to = end ? textIn(fields[end.field.id]) : null;
  const last = to === null || !end ? null : placeOf(to, end.timeZone);
  if (to === null || !last) return { first: first.day, last: first.day, state: 'open', start: from, end: null };
  if (last.day < first.day || (first.ms !== null && last.ms !== null && last.ms < first.ms)) return { first: first.day, last: first.day, state: 'reversed', start: from, end: to };
  return { first: first.day, last: last.isMidnight && last.day > first.day ? last.day - 1 : last.day, state: 'whole', start: from, end: to };
}

/** The same time of day so many days later, as clocks in the time zone show it. A time that a clock change skips becomes the one after it. */
export function shifted(value: string, days: number, timeZone: string | null): string {
  if (value.length <= 10 || timeZone === null) return Temporal.PlainDate.from(value.slice(0, 10)).add({ days }).toString();
  return new Date(Temporal.Instant.from(value).toZonedDateTimeISO(timeZone).add({ days }).epochMilliseconds).toISOString();
}
/** Where a new value goes on this day. With a time it is nine in the morning, as in the editor of a cell. */
export const valueOn = (day: Day, { timeZone }: DateField): string => (timeZone === null ? isoOf(day) : momentOf(isoOf(day), '09:00', timeZone) ?? isoOf(day));

/** New values of the two fields. What is missing stays as it is. */
export interface Placed { start?: string; end?: string }
/** Both ends move, so the record stays as long as it is. */
export const moved = ({ start, end }: Span, days: number, dated: Dated): Placed => ({
  start: shifted(start, days, dated.start.timeZone), ...(end !== null && dated.end ? { end: shifted(end, days, dated.end.timeZone) } : {}),
});
/** One end moves, at most up to the other one. A record without an end, or with one before its start, gets one. null: nothing changes. */
export function resized(span: Span, side: 'start' | 'end', days: number, dated: Dated): Placed | null {
  if (!dated.end) return null;
  const isWhole = span.state === 'whole' && span.end !== null;
  if (side === 'start' && !isWhole) return null;
  const placed = (by: number): Placed => {
    if (side === 'start') return { start: shifted(span.start, by, dated.start.timeZone) };
    if (isWhole && dated.end) return { end: shifted(span.end ?? '', by, dated.end.timeZone) };
    const isAlike = (dated.start.timeZone === null) === (dated.end?.timeZone === null);
    return { end: isAlike ? shifted(span.start, by, dated.start.timeZone) : valueOn(span.first + by, dated.end ?? dated.start) };
  };
  for (let by = days; by !== 0; by -= Math.sign(by)) {
    const next = placed(by);
    if (spanOf({ [dated.start.field.id]: next.start ?? span.start, [dated.end.field.id]: next.end ?? span.end }, dated)?.state === 'whole') return next;
  }
  return null;
}
