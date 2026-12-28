import type { Lines } from './lines.ts';

/** Place of the record in the list, and index of the column. */
export interface Spot { place: number; column: number }
/** `active` has the focus, `anchor` is the corner across from it. */
export interface Selection { active: Spot; anchor: Spot }
export interface Block { top: number; bottom: number; left: number; right: number }

export const only = (spot: Spot): Selection => ({ active: spot, anchor: spot });
export const blockOf = ({ active, anchor }: Selection): Block => ({
  top: Math.min(active.place, anchor.place), bottom: Math.max(active.place, anchor.place), left: Math.min(active.column, anchor.column), right: Math.max(active.column, anchor.column),
});
export const isIn = (block: Block, { place, column }: Spot): boolean => place >= block.top && place <= block.bottom && column >= block.left && column <= block.right;
export const isSingle = (block: Block): boolean => block.top === block.bottom && block.left === block.right;

/** The selection after columns came, went or moved. `before`, `after`: the fields of the columns. A block that would now have other fields in it becomes one cell. */
export function followed({ active, anchor }: Selection, before: readonly string[], after: readonly string[]): Selection | null {
  if (after.length === 0) return null;
  const follow = (spot: Spot): Spot => { const at = after.indexOf(before[spot.column] ?? ''); return { ...spot, column: at < 0 ? Math.min(spot.column, after.length - 1) : at }; };
  const next = { active: follow(active), anchor: follow(anchor) };
  const inside = (all: readonly string[], one: Selection): string => { const { left, right } = blockOf(one); return all.slice(left, right + 1).toSorted().join(); };
  return inside(before, { active, anchor }) === inside(after, next) ? next : only(next.active);
}

interface Move { rows: number; columns: number; /** Keep the anchor, so the block grows. */ extend: boolean }
/** What a key does. null: nothing here. `page`: how many records fit on the screen. */
export function moveFor(key: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }, page: number): Move | null {
  const far = key.ctrlKey || key.metaKey;
  const extend = key.shiftKey;
  switch (key.key) {
    case 'ArrowDown': return { rows: far ? Infinity : 1, columns: 0, extend };
    case 'ArrowUp': return { rows: far ? -Infinity : -1, columns: 0, extend };
    case 'ArrowRight': return { rows: 0, columns: far ? Infinity : 1, extend };
    case 'ArrowLeft': return { rows: 0, columns: far ? -Infinity : -1, extend };
    case 'Home': return { rows: far ? -Infinity : 0, columns: -Infinity, extend };
    case 'End': return { rows: far ? Infinity : 0, columns: Infinity, extend };
    case 'PageDown': return { rows: page, columns: 0, extend };
    case 'PageUp': return { rows: -page, columns: 0, extend };
    case 'Tab': return { rows: 0, columns: extend ? -1 : 1, extend: false };
    default: return null;
  }
}
export function moved({ active, anchor }: Selection, { rows, columns, extend }: Move, lines: Lines, columnCount: number): Selection {
  const place = rows === 0 ? active.place : lines.step(active.place, Math.max(-lines.shown, Math.min(lines.shown, rows)));
  const next = { place, column: Math.max(0, Math.min(columnCount - 1, active.column + columns)) };
  return { active: next, anchor: extend ? anchor : next };
}
