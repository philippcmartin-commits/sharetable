import { t } from '@sharetable/shared';
import type { ChartGroup, DashboardItem, ItemAnswer, TableDescription } from '@sharetable/shared';
import type { Day } from '../../../../boards/dates/days.ts';
import { dateOf } from '../../../../boards/dates/days.ts';
import { textOf } from '../../../../fields/format.ts';
import { lookOf } from '../../../../fields/look.ts';
import { dayOfKey, periodName, periodShort, periods } from './dates.ts';
import type { Measure } from './measure.ts';

export type ChartItem = Extract<DashboardItem, { kind: 'chart' }>;
export type ChartAnswer = Extract<ItemAnswer, { kind: 'chart' }>;
export interface Row { group: ChartGroup; name: string; /** Below an axis. */ short: string; /** Not from the server: a date without records. */ isMade: boolean; values: (number | null)[] }
/** All numbers of an answer with names, in the order they are drawn. */
export interface Groups {
  /** On the axis. */ rows: Row[]; /** Beside an axis of dates: what has no date, and the rest. */ aside: Row[];
  series: { group: ChartGroup; name: string }[]; isTime: boolean;
  /** Dates without records are missing on the axis, because they would be too many or nobody knows them. */ hasHoles: boolean;
}

/** `fills`: dates without records become groups of their own. */
export function groupsOf(item: ChartItem, answer: ChartAnswer, measure: Measure, table: TableDescription, timeZone: string, fills: boolean): Groups {
  // Counting or adding up nothing is 0. An average of nothing is nothing.
  const nothing = measure.adds ? 0 : null;
  const series = item.splitBy === null || answer.series.length === 0 ? [{ group: { key: null, name: measure.name, color: null }, name: measure.name }]
    : named(answer.series, (group) => nameIn(group, item.splitBy, table, timeZone));
  const days = answer.groups.map(({ key, isRest }) => (item.interval === null || isRest ? null : dayOfKey(key, timeZone)));
  const known = days.filter((day) => day !== null);
  const isOneYear = new Set(known.map((day) => dateOf(day).year)).size < 2;
  const rowOf = (group: ChartGroup, name: string, day: Day | null, values: (number | null)[]): Row => {
    const texts = day === null || item.interval === null ? { name, short: name } : { name: periodName(day, item.interval), short: periodShort(day, item.interval, isOneYear) };
    return { group, values, isMade: false, ...texts };
  };
  const all = named(answer.groups, (group) => nameIn(group, item.groupBy, table, timeZone)).map(({ group, name }, index) => (
    { day: days[index] ?? null, row: rowOf(group, name, days[index] ?? null, series.map((_, line) => answer.values[line]?.[index] ?? nothing)) }));
  // A line through dates that are sorted by size would say nothing.
  const isTime = known.length > 0 && (item.order === 'group' || item.shape === 'line' || item.shape === 'area');
  if (!isTime) return { rows: all.map(({ row }) => row), aside: [], series, isTime: false, hasHoles: false };
  const byDay = new Map(all.flatMap(({ day, row }) => (day === null ? [] : [[day, row] as const])));
  const dates = [...byDay.keys()].sort((a, b) => a - b);
  // With a rest nobody knows whether a missing date has no records or is in the rest.
  const hasRest = all.some(({ row }) => row.group.isRest);
  const every = fills && !hasRest ? periods(dates, item.interval ?? 'day') : null;
  const made = (day: Day): Row => ({ ...rowOf({ key: null, name: '', color: null }, '', day, series.map(() => nothing)), isMade: true });
  return {
    rows: (every ?? dates).map((day) => byDay.get(day) ?? made(day)), aside: all.flatMap(({ day, row }) => (day === null ? [row] : [])),
    series, isTime: true, hasHoles: fills && every === null,
  };
}
function nameIn({ key, name }: ChartGroup, fieldId: string | null, table: TableDescription, timeZone: string): string {
  if (key === null) return name || t('Empty');
  const field = table.fields.find((one) => one.id === fieldId);
  if (typeof key === 'number' && field) return textOf(key, lookOf(field, { timeZone, tables: [table] }));
  if (typeof key === 'boolean') return name || (key ? t('Checked') : t('Not checked'));
  return name.trim() || t('Without a name');
}
/** The rest gets a name that no group has. */
function named(groups: readonly ChartGroup[], nameOf: (group: ChartGroup) => string): { group: ChartGroup; name: string }[] {
  const all = groups.map((group) => ({ group, name: group.isRest ? '' : nameOf(group) }));
  return all.map((one) => (one.group.isRest ? { ...one, name: restName(all.map(({ name }) => name)) } : one));
}
export const restName = (names: readonly string[]): string => (names.some((name) => name.trim().toLowerCase() === t('Other').toLowerCase()) ? t('Everything else') : t('Other'));
