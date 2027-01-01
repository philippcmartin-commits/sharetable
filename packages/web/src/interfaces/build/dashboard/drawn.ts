import type { DashboardItem } from '@toastable/shared';
import { isOver, scrollBy } from './follow.ts';
import { boxesOf, columnsAt, onPage, placeAt, remsOf, spotsFor } from './lines.ts';
import type { Point, Size } from './lines.ts';

const pixels = (length: string): number => Number.parseFloat(length) || 0;
const remNow = (): number => pixels(getComputedStyle(document.documentElement).fontSize) || 16;

/** How high each item is by itself. Beside something higher a text is drawn as high as the line, so for a moment it isn't. */
export function heightsOn(grid: HTMLElement, count: number): number[] {
  grid.style.alignItems = 'start';
  const heights = [...grid.children].slice(0, count).map((child) => (child as HTMLElement).offsetHeight);
  grid.style.alignItems = '';
  return heights;
}
interface Dragged { items: readonly DashboardItem[]; heights: readonly number[]; /** The one that is moved. null: a new one. */ from: number | null; like: Pick<DashboardItem, 'kind' | 'width' | 'height'> }
/** Where on the page something would stand that is let go at this point of the screen, and how large. null: it isn't above the page. `own`: see `placeAt`. Near its upper or lower edge the page scrolls. */
export function spotOn(grid: HTMLElement, { items, heights, from, like }: Dragged, at: Point, own: number | null): { place: number; size: Size } | null {
  const scroller = grid.parentElement;
  const frame = scroller?.getBoundingClientRect();
  if (!scroller || !frame || !isOver(frame, at)) return null;
  const by = scrollBy(frame, at.y);
  if (by !== 0) scroller.scrollBy(0, by);
  const [rem, width] = [remNow(), grid.offsetWidth];
  const layout = { width, gap: pixels(getComputedStyle(grid).columnGap) };
  const sizes = items.map((item, index): Size => ({ columns: columnsAt(item.width, width / rem), height: heights[index] ?? 0 }));
  const size = { columns: columnsAt(like.width, width / rem), height: from === null ? remsOf(like) * rem : heights[from] ?? 0 };
  const others = from === null ? sizes : sizes.toSpliced(from, 1);
  const end = Math.max(0, ...boxesOf(others, layout).map(({ bottom }) => bottom));
  return { place: placeAt(spotsFor(others, size, layout), onPage(at, grid.getBoundingClientRect(), width), own, end), size };
}
