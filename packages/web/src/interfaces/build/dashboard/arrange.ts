import type { DashboardItem } from '@sharetable/shared';

export const COLUMNS = 12;
export const ITEMS_MOST = 40;
const LEAST = 2;
const HEIGHTS = ['low', 'medium', 'high'] as const;
type Height = DashboardItem['height'];
/** As in `ItemView.module.css`. Only how they compare to each other counts. */
const REMS: Readonly<Record<Height, number>> = { low: 10.5, medium: 20, high: 32 };

export const widthIn = (width: number): number => Math.min(COLUMNS, Math.max(LEAST, Math.round(width)));
export const heightBeside = (height: Height, by: number): Height => HEIGHTS[Math.min(HEIGHTS.length - 1, Math.max(0, HEIGHTS.indexOf(height) + by))] ?? height;
/** `to`: its place afterwards. */
export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const [one] = items.slice(from, from + 1);
  const place = Math.min(items.length - 1, Math.max(0, to));
  return one === undefined || place === from ? [...items] : items.toSpliced(from, 1).toSpliced(place, 0, one);
}

interface Box { left: number; top: number; right: number; bottom: number }
/** Where something would stand that is let go here, as a place between the others from 0 to their number. They follow each other in lines, from the left. */
export function dropPlace(boxes: readonly Box[], x: number, y: number): number {
  const before = boxes.findIndex(({ left, top, right, bottom }) => y < top || (y < bottom && x < (left + right) / 2));
  return before < 0 ? boxes.length : before;
}
/** The place that `moved` wants, from a place between the items. */
export const placeAfterDrop = (from: number, between: number): number => (between > from ? between - 1 : between);

/** Columns, if the right edge is pulled to `x`. `gap`: between two columns. */
export const widthAt = (x: number, left: number, grid: { width: number; gap: number }): number => widthIn((x - left + grid.gap) / ((grid.width + grid.gap) / COLUMNS));
/** The height that is nearest, if the lower edge is pulled so far. `now` and its pixels say how large a rem is on the screen. */
export function heightAt(pixels: number, now: { height: Height; pixels: number }): Height {
  const rems = pixels / (now.pixels / REMS[now.height]);
  return HEIGHTS.reduce((best, one) => (Math.abs(REMS[one] - rems) < Math.abs(REMS[best] - rems) ? one : best));
}

/** From this width on, in rem, readers get the twelve columns. As in `ItemView.module.css`, and more for the edges and a scrollbar. */
const WHOLE = 66;
const SMALLEST = 0.6;
/** Beside the settings there is less room than readers have, so the whole dashboard is drawn smaller instead of in other lines. On a phone it stands below each other, as for readers. */
export const scaleFor = (rems: number): number => (rems >= WHOLE || rems < WHOLE * SMALLEST ? 1 : Math.floor((rems / WHOLE) * 100) / 100);
