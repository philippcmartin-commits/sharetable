import type { BaseDescription, ChartGroup, Condition, DashboardItem, FieldDescription, Id, Operand, Operator } from '@toastable/shared';
import { dateOf, dayOf, isoOf } from '../../boards/dates/days.ts';
import type { Day } from '../../boards/dates/days.ts';
import { operatorsOf, valueKind } from '../../filter/conditions.ts';
import { dayZoneOf } from '../../fields/zones.ts';
import { dayText } from '../../fields/format.ts';

export type Chart = Extract<DashboardItem, { kind: 'chart' }>;
type Interval = NonNullable<Chart['interval']>;
const LONG: Readonly<Record<Interval, Temporal.DurationLike>> = { day: { days: 1 }, week: { weeks: 1 }, month: { months: 1 }, quarter: { months: 3 }, year: { years: 1 } };
/** The server cuts the names of groups here, so a longer value can't be found by its group. */
const LONGEST_KEY = 200;

/** The field by which somebody can get from a group to its records. null: the page only counts by it, so nobody may filter by it. */
export function openField(chart: Chart, fields: readonly FieldDescription[]): FieldDescription | null {
  const isShown = (id: Id<'field'>): boolean => chart.source.fields.some((field) => field.fieldId === id && field.shown);
  return isShown(chart.groupBy) ? fields.find(({ id }) => id === chart.groupBy) ?? null : null;
}
/** What the records of a group have in common. null: it can't be said with conditions. */
export function groupFilter({ key, isRest }: ChartGroup, field: FieldDescription, interval: Chart['interval'], base: BaseDescription): Condition[] | null {
  if (isRest) return null;
  const operators = operatorsOf(field, base);
  const condition = (operator: Operator, value?: Operand): Condition => ({ fieldId: field.id, operator, ...(value === undefined ? {} : { value }) });
  if (key === null) return operators.includes('isEmpty') ? [condition('isEmpty')] : null;
  if (interval !== null) {
    const timeZone = dayZoneOf(field, base);
    const first = dayIn(key, timeZone);
    if (first === null) return null;
    const on = (day: Day): Operand => ({ mode: 'exactDate', date: isoOf(day), timeZone });
    const last = dayOf(dateOf(first).add(LONG[interval])) - 1;
    return last === first ? [condition('is', on(first))] : [condition('gte', on(first)), condition('lte', on(last))];
  }
  if (typeof key === 'string' && key.length >= LONGEST_KEY) return null;
  const isChosen = operators.includes('hasAnyOf') && ['options', 'people', 'records'].includes(valueKind(field, 'hasAnyOf', base));
  if (operators.includes('is') && !isChosen) return valueKind(field, 'is', base) === 'day' ? null : [condition('is', key)];
  return operators.includes('hasAnyOf') && typeof key === 'string' ? [condition('hasAnyOf', [key])] : null;
}
function dayIn(key: string | number | boolean, timeZone: string): Day | null {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(key)) return null;
  try { return dayOf(dayText(key, 'iso', timeZone)); } catch { return null; }
}
