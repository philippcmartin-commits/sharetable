import type { Scale } from './steps.ts';

/** One bar, or one part of a stacked one. The same for standing and lying bars: `from` and `to` along the value, `at` and `thick` across it. In pixels. */
export interface Bar { row: number; series: number; from: number; to: number; at: number; thick: number; /** The end that shows the value, so it is round. */ isEnd: boolean }
type Values = readonly (readonly (number | null)[])[];
const THICKEST = 24;
const GAP = 2;
/** Something small beside something very large is still something. */
const LEAST = 1.5;

/** Where each part begins and ends: values above zero on one side, those below on the other. For each series a line. */
export function stacked(values: Values): { from: number; to: number }[][] {
  const [up, down] = [new Map<number, number>(), new Map<number, number>()];
  return values.map((line) => line.map((value, row) => {
    const side = (value ?? 0) < 0 ? down : up;
    const from = side.get(row) ?? 0;
    const to = from + (value ?? 0);
    side.set(row, to);
    return { from, to };
  }));
}
/** `step`: room for one row, bars and air. */
export function barsOf(values: Values, isStacked: boolean, step: number, scale: Scale): Bar[] {
  const beside = isStacked ? 1 : Math.max(1, values.length);
  const room = Math.min(step * 0.8, beside * THICKEST + (beside - 1) * GAP);
  const gap = room / beside >= 5 ? GAP : room / beside >= 2.5 ? 1 : 0;
  const thick = (room - gap * (beside - 1)) / beside;
  const start = (row: number, series: number): number => step * (row + 0.5) - room / 2 + (isStacked ? 0 : series * (thick + gap));
  if (!isStacked) {
    return values.flatMap((line, series) => line.flatMap((value, row) => {
      if (value === null || value === 0) return [];
      return [{ row, series, ...reach(scale(0), scale(value), value), at: start(row, series), thick, isEnd: true }];
    }));
  }
  const parts = stacked(values);
  const ends = new Map<string, number>();
  values.forEach((line, series) => { line.forEach((value, row) => { if (value) ends.set(`${row} ${value < 0}`, series); }); });
  return values.flatMap((line, series) => line.flatMap((value, row) => {
    const part = parts[series]?.[row];
    if (!value || !part) return [];
    const { from, to } = reach(scale(part.from), scale(part.to), value);
    // The part before it ends here, so a little of the background separates them.
    const isShifted = part.from !== 0 && Math.abs(to - from) > GAP + 1;
    return [{ row, series, from: isShifted ? from + Math.sign(to - from) * GAP : from, to, at: start(row, series), thick, isEnd: ends.get(`${row} ${value < 0}`) === series }];
  }));
  function reach(from: number, to: number, value: number): { from: number; to: number } {
    if (Math.abs(to - from) >= LEAST) return { from, to };
    return { from, to: from + LEAST * Math.sign(value) * Math.sign(scale(Infinity) - scale(-Infinity)) };
  }
}
