import type { Day } from '../dates/days.ts';

/** Height of one bar with its gap. */ export const LANE = 28;
/** Room above and below the bars of a group. */ const PADDING = 6;
interface Lasting { id: string; place: number; span: { first: Day; last: Day } }
/** Records with the same values, one after the other in the list. */ export interface Part { key: string; label: string; hue: string | undefined; start: number; count: number }
export interface Row extends Part { top: number; height: number }
export interface Laid<T> { item: T; top: number }

/** Puts each bar into the first lane that is free by then. Wants them in the order in which they begin. */
export function packed(items: readonly Pick<Lasting, 'span'>[]): number[] {
  /** The last day that is taken in each lane. */ const ends: Day[] = [];
  return items.map(({ span: { first, last } }) => {
    const free = ends.findIndex((end) => end < first);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = last;
    return lane;
  });
}
/**
 * One row for each group. `items` in the order of the list, `order` is the one of time. `seen`: the days that count for the height and the
 * number of a group, because more is loaded than can be seen.
 */
export function layGroups<T extends Lasting>(
  parts: readonly Part[], items: readonly T[], order: (one: T, other: T) => number, [from, to]: readonly [Day, Day] = [-Infinity, Infinity],
): { rows: Row[]; bars: Laid<T>[]; height: number } {
  const [rows, bars]: [Row[], Laid<T>[]] = [[], []];
  let [top, at] = [0, 0];
  for (const part of parts) {
    const mine: T[] = [];
    for (; at < items.length && (items[at]?.place ?? 0) < part.start + part.count; at += 1) { const item = items[at]; if (item && item.place >= part.start) mine.push(item); }
    mine.sort(order);
    const lanes = packed(mine);
    const seen = lanes.filter((_, index) => { const span = mine[index]?.span; return span && span.first <= to && span.last >= from; });
    const height = seen.reduce((most, lane) => Math.max(most, lane + 1), 1) * LANE + 2 * PADDING;
    mine.forEach((item, index) => { bars.push({ item, top: top + PADDING + (lanes[index] ?? 0) * LANE }); });
    rows.push({ ...part, count: seen.length, top, height });
    top += height;
  }
  return { rows, bars, height: top };
}
