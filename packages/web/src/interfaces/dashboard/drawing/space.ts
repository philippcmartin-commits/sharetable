import { t } from '@sharetable/shared';
import type { Chart } from './data/chart.ts';
import { valueText } from './data/measure.ts';
import type { Measure } from './data/measure.ts';
import type { Paint } from './data/paints.ts';
import type { HintText } from './Hint.tsx';
import type { Bar } from './shape/bars.ts';
import type { Room } from './useRoom.ts';

/** What each kind of chart gets to draw itself into a room. */
export interface SpaceProps { chart: Chart; measure: Measure; room: Room; label: string; openerOf: (row: number) => (() => void) | null }

/** Colours belong to the series, or to the rows if those are options. */
export const paintFor = ({ rowPaints, series }: Chart) => (bar: Bar): Paint => rowPaints?.[bar.row] ?? series[bar.series]?.paint ?? 'other';
/** Name and exact values of a row. A total only where it is true, see `hasTotal`. */
export function rowHints({ rows, series, rowPaints, isSplit, hasTotal }: Chart, measure: Measure): (row: number) => HintText {
  return (row) => {
    const values = series.map(({ values: line }) => line[row] ?? null);
    // Of many series only those that are there. If none is, all of them say so.
    const isThere = values.map((value) => series.length <= 4 || (value !== null && value !== 0));
    const lines = series.map(({ name, paint }, index) => ({ value: valueText(values[index] ?? null, measure), name, paint: isSplit ? paint : rowPaints?.[row] ?? paint }));
    const shown = isThere.some(Boolean) ? lines.filter((_, index) => isThere[index]) : lines.slice(0, 1).map((line) => ({ ...line, name: measure.name, paint: null }));
    const total = values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return { title: rows[row]?.name ?? '', lines: shown, ...(isSplit && hasTotal && shown.length > 1 ? { foot: t('{sum} together', { sum: valueText(total, measure) }) } : {}) };
  };
}
