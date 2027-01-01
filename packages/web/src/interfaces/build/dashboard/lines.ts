import type { DashboardItem } from '@toastable/shared';
import { COLUMNS, REMS } from './arrange.ts';

export interface Point { x: number; y: number }
interface Box { left: number; top: number; right: number; bottom: number }
/** What something takes on the page: columns, and pixels of the page before it is drawn smaller. */
export interface Size { columns: number; height: number }
/** The twelve columns as they are drawn now: their width together, and the gap between two of them and two lines. */
interface Grid { width: number; gap: number }

/** On a tablet half of the columns or all of them, and on a phone everything stands below each other. As in `ItemView.module.css`. */
export const columnsAt = (width: number, rems: number): number => (rems <= 40 ? COLUMNS : rems <= 62 ? (width <= COLUMNS / 2 ? COLUMNS / 2 : COLUMNS) : width);
/** Below it nobody can read a chart or a list, and a text is as high as what is written. As in `ItemView.module.css`. */
export const remsOf = ({ kind, height }: Pick<DashboardItem, 'kind' | 'height'>): number => (kind === 'text' ? 5.5 : kind === 'button' ? 7 : kind === 'chart' || kind === 'list' ? Math.max(16.5, REMS[height]) : REMS[height]);

/** Where things stand that follow each other in lines from the left, measured from the corner of the first one. A line is as high as the highest in it. */
export function boxesOf(sizes: readonly Size[], { width, gap }: Grid): Box[] {
  const column = (width + gap) / COLUMNS;
  let [taken, top, highest] = [0, 0, 0];
  return sizes.map(({ columns, height }) => {
    if (taken + columns > COLUMNS) { top += highest + gap; taken = 0; highest = 0; }
    const left = taken * column;
    taken += columns;
    highest = Math.max(highest, height);
    return { left, top, right: left + columns * column - gap, bottom: top + height };
  });
}
/** For each place between the others, from 0 to their number: where the one that is dragged would stand. */
export const spotsFor = (others: readonly Size[], one: Size, grid: Grid): Box[] => Array.from({ length: others.length + 1 }, (_, place) => (
  boxesOf([...others.slice(0, place), one], grid).at(-1) ?? { left: 0, top: 0, right: 0, bottom: 0 }));

/** For CSS. */
export const shifted = ({ x, y }: Point): string => `${x}px ${y}px`; // no text
/** A point of the screen, measured on the page. `around`: where the page is on the screen, which may draw it smaller than it is wide (`width`). */
export function onPage(at: Point, around: { left: number; top: number; width: number }, width: number): Point {
  const scale = around.width / width || 1;
  return { x: (at.x - around.left) / scale, y: (at.y - around.top) / scale };
}

const beside = (at: number, from: number, to: number): number => Math.max(from - at, at - to, 0);
/**
 * The place whose spot is below the pointer, or the nearest: first in the same line, then beside, then by its middle. It depends on nothing that is shown, or
 * things would jump back and forth. `own`: the place that is left only when the pointer leaves its spot. `end`: the lower edge of the others. Below it is behind all of them.
 */
export function placeAt(spots: readonly Box[], at: Point, own: number | null, end: number): number {
  const home = own === null ? undefined : spots[own];
  const away = ({ left, top, right, bottom }: Box): [number, number, number] => [beside(at.y, top, bottom), beside(at.x, left, right), Math.hypot(at.x - (left + right) / 2, at.y - (top + bottom) / 2)];
  if (home && own !== null && away(home)[0] === 0 && away(home)[1] === 0) return own;
  if (at.y > end) return spots.length - 1;
  const all = spots.map((spot, place) => ({ place, far: away(spot) }));
  return all.toSorted((a, b) => a.far[0] - b.far[0] || a.far[1] - b.far[1] || a.far[2] - b.far[2])[0]?.place ?? 0;
}
/** The place of each item while another one is shown at `place`. `from`: the item that is moved itself. In numbers for CSS, which draws them in this order. */
export function orderWhile(index: number, from: number | null, place: number): number {
  if (index === from) return place;
  const among = from !== null && index > from ? index - 1 : index;
  return among < place ? among : among + 1;
}
