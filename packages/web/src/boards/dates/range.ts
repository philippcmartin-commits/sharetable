import type { Part } from '../../table/TableData.ts';
import type { AskedFilter } from '../../table/viewConfig.ts';
import { isoOf } from './days.ts';
import type { Day } from './days.ts';
import { spanOf } from './spans.ts';
import type { DateField, Dated } from './spans.ts';

type One = Extract<AskedFilter['items'][number], { field: string }>;
const onDay = ({ field, timeZone }: DateField, operator: 'lte' | 'gte', day: Day): One => ({ field: field.id, operator, value: { mode: 'exactDate', date: isoOf(day), timeZone: timeZone ?? 'UTC' } });

/**
 * The records that touch these days, both included. They begin before the range ends, and either begin or end after it begins. "Begin" counts
 * as well because a record can have no end, or one before its start.
 */
export function rangeOf(dated: Dated, first: Day, last: Day): Part {
  const from = onDay(dated.start, 'gte', first);
  return {
    filter: { match: 'all', items: [onDay(dated.start, 'lte', last), dated.end ? { match: 'any', items: [from, onDay(dated.end, 'gte', first)] } : from] },
    fits: ({ fields }) => { const span = spanOf(fields, dated); return span !== null && span.first <= last && span.last >= first; },
  };
}
/** The records that have no place because they have no start. */
export const withoutDate = (dated: Dated): Part => ({
  filter: { match: 'all', items: [{ field: dated.start.field.id, operator: 'isEmpty' }] }, fits: ({ fields }) => spanOf(fields, dated) === null,
});
