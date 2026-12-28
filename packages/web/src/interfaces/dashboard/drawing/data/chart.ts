import { t } from '@sharetable/shared';
import type { ChartGroup, TableDescription } from '@sharetable/shared';
import { groupsOf, restName } from './groups.ts';
import type { ChartAnswer, ChartItem, Groups, Row } from './groups.ts';
import { valueText } from './measure.ts';
import type { Measure } from './measure.ts';
import { MOST_PAINTS, haveHues, paintOf, slotsFor } from './paints.ts';
import type { Paint, Slots } from './paints.ts';

/** One colour of a chart: a value for each row. */
export interface Series { name: string; paint: Paint; values: (number | null)[] }
/** What is drawn, which can be less than what the table shows. */
export interface Chart {
  shape: 'bar' | 'stackedBar' | 'line' | 'area' | 'round'; hasHole: boolean;
  rows: Row[]; series: Series[]; /** One for each row, if the rows and not the series have colours. */ rowPaints: Paint[] | null;
  isTime: boolean; isSplit: boolean;
  /** Adding up the series of one row gives something true: no record counts twice. */ hasTotal: boolean;
  notes: string[]; slots: Slots;
}
const sum = (values: readonly (number | null)[]): number => values.reduce<number>((all, value) => all + (value ?? 0), 0);
const REST: ChartGroup = { key: null, name: '', color: null, isRest: true };

/** Why the shape that was chosen would tell something wrong, and what is drawn instead. */
function shapeFor(item: ChartItem, answer: ChartAnswer, measure: Measure): { shape: Chart['shape']; note: string | null } {
  const isRound = item.shape === 'pie' || item.shape === 'donut';
  const isNegative = answer.values.some((line) => line.some((value) => value !== null && value < 0));
  if (isRound) {
    if (!measure.adds) return { shape: 'bar', note: t('Only counts and sums are parts of a whole, so this is shown as bars.') };
    return isNegative ? { shape: 'bar', note: t('A circle can\'t show values below zero, so this is shown as bars.') } : { shape: 'round', note: null };
  }
  if (item.splitBy === null) return { shape: item.shape === 'stackedBar' ? 'bar' : item.shape as Chart['shape'], note: null };
  if (item.shape === 'stackedBar' && !measure.adds) return { shape: 'bar', note: t('Only counts and sums can be stacked, so the bars stand side by side.') };
  if (item.shape === 'area' && !measure.adds) return { shape: 'line', note: t('Only counts and sums can be stacked, so this is shown as lines.') };
  if (item.shape === 'area' && isNegative) return { shape: 'line', note: t('Areas with values below zero can\'t be stacked, so this is shown as lines.') };
  return { shape: item.shape as Chart['shape'], note: null };
}
interface Shown { chart: Chart; groups: Groups }
export function chartOf(item: ChartItem, answer: ChartAnswer, measure: Measure, table: TableDescription, timeZone: string, kept: Slots): Shown {
  const { shape, note } = shapeFor(item, answer, measure);
  const groups = groupsOf(item, answer, measure, table, timeZone, shape !== 'round');
  const isSplit = item.splitBy !== null;
  const base = { shape, hasHole: item.shape === 'donut', isTime: groups.isTime, isSplit, hasTotal: measure.adds && !countsTwice(isSplit ? item.splitBy : item.groupBy, table) };
  const notes = note === null ? [] : [note];
  if (shape === 'round') {
    const { rows, slots, paints } = foldRows([...groups.rows, ...groups.aside], kept);
    return { groups, chart: { ...base, rows, series: [{ name: measure.name, paint: { slot: 1 }, values: rows.map(({ values }) => values[0] ?? null) }], rowPaints: paints, notes, slots } };
  }
  notes.push(...asideNotes(groups, measure, isSplit && !base.hasTotal));
  const { rows } = groups;
  if (!isSplit) {
    const isHued = shape === 'bar' && haveHues(rows.map(({ group }) => group));
    const series: Series[] = [{ name: measure.name, paint: { slot: 1 }, values: rows.map(({ values }) => values[0] ?? null) }];
    return { groups, chart: { ...base, rows, series, rowPaints: isHued ? rows.map(({ group }) => paintOf(group, true, kept)) : null, notes, slots: kept } };
  }
  const { series, slots, left } = foldSeries(groups, measure, kept);
  if (left > 0) notes.push(t('Only the {most} with the largest values are drawn. The table has {left} more.', { most: MOST_PAINTS, left }));
  return { groups, chart: { ...base, rows, series, rowPaints: null, notes, slots } };
}
/** A record with two options is in both groups, so the groups together are more than there is. */
function countsTwice(fieldId: string | null, table: TableDescription): boolean {
  const field = table.fields.find((one) => one.id === fieldId);
  // Of a field that isn't there nobody knows.
  if (!field || field.type === 'link') return !field?.options.single;
  return ['multiSelect', 'multiUser', 'attachment', 'lookup', 'formula'].includes(field.type);
}
/** The places of the largest, in the order they had. */
function largest(sizes: readonly number[], most: number): Set<number> {
  return new Set(sizes.map((size, index) => ({ size, index })).sort((a, b) => b.size - a.size || a.index - b.index).slice(0, most).map(({ index }) => index));
}
function foldRows(all: readonly Row[], kept: Slots): { rows: Row[]; paints: Paint[]; slots: Slots } {
  const own = all.filter(({ group }) => !group.isRest);
  const stay = largest(own.map(({ values }) => values[0] ?? 0), MOST_PAINTS);
  const rest = [...own.filter((_, index) => !stay.has(index)), ...all.filter(({ group }) => group.isRest)];
  const rows = own.filter((_, index) => stay.has(index));
  const slots = slotsFor(rows.map(({ group }) => group), kept);
  const isHued = haveHues(rows.map(({ group }) => group));
  const name = restName(rows.map((row) => row.name));
  const shown = rest.length === 0 ? rows : [...rows, { group: REST, name, short: name, isMade: false, values: [sum(rest.map(({ values }) => values[0] ?? null))] }];
  return { rows: shown, paints: shown.map(({ group }) => paintOf(group, isHued, slots)), slots };
}
/** `left`: so many are not drawn, because averages can't be put together. */
function foldSeries({ rows, series }: Groups, measure: Measure, kept: Slots): { series: Series[]; slots: Slots; left: number } {
  const all = series.map(({ group, name }, line) => ({ group, name, values: rows.map(({ values }) => values[line] ?? null) }));
  const own = all.filter(({ group }) => !group.isRest);
  const stay = largest(own.map(({ values }) => sum(values.map((value) => Math.abs(value ?? 0)))), MOST_PAINTS);
  const shown = own.filter((_, index) => stay.has(index));
  const others = own.filter((_, index) => !stay.has(index));
  const rest = all.filter(({ group }) => group.isRest);
  const slots = slotsFor(shown.map(({ group }) => group), kept);
  const isHued = haveHues(shown.map(({ group }) => group));
  const drawn: Series[] = shown.map(({ group, name, values }) => ({ name, values, paint: paintOf(group, isHued, slots) }));
  if (!measure.adds) return { series: [...drawn, ...rest.map(({ name, values }) => ({ name, values, paint: 'other' as const }))], slots, left: others.length };
  const together = [...others, ...rest];
  if (together.length > 0) drawn.push({ name: restName(shown.map(({ name }) => name)), paint: 'other', values: rows.map((_, index) => sum(together.map(({ values }) => values[index] ?? null))) });
  return { series: drawn, slots, left: 0 };
}
/** What an axis of dates can't show. `isUnclear`: several values that can't be added up. */
function asideNotes({ aside, hasHoles }: Groups, measure: Measure, isUnclear: boolean): string[] {
  const together = (row: Row): string | null => (measure.adds ? (isUnclear ? null : valueText(sum(row.values), measure)) : row.values.length === 1 ? valueText(row.values[0] ?? null, measure) : null);
  const notes = aside.map((row) => {
    const text = together(row);
    if (row.group.isRest) return text === null ? t('The dates with the smallest values are not drawn.') : t('The dates with the smallest values are not drawn, together {sum}.', { sum: text });
    return text === null ? t('What has no date is only in the table.') : t('Without a date: {value}.', { value: text });
  });
  if (hasHoles && !aside.some(({ group }) => group.isRest)) notes.push(t('Dates without records are left out.'));
  return notes;
}
