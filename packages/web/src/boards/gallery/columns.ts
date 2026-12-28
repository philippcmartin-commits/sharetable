/** Cards are at least this wide, so that a field and its name fit next to each other. */
const LEAST = 240;
export const GAP = 12;
export const columnCount = (width: number): number => Math.max(1, Math.floor((width + GAP) / (LEAST + GAP)));
/** Where an arrow key goes from a card. The last row can be shorter than the others. null: not a key that moves. */
export function nextIndex(key: string, index: number, { count, columns, page }: { count: number; columns: number; page: number }): number | null {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns, PageUp: -columns * page, PageDown: columns * page }[key];
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (by === undefined) return null;
  const to = index + by;
  if (to < 0) return Math.abs(by) === 1 ? index : index % columns;
  // From the last but one row down to a shorter last one: to its last card.
  if (to >= count) return Math.floor(index / columns) < Math.floor((count - 1) / columns) ? count - 1 : index;
  return to;
}
