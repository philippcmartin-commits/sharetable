import type { Field, StoredCell } from '@sharetable/shared';
import { behaviourOf, isCellError, itemsOf, shownField } from './context.ts';
import type { CellContext } from './context.ts';
import { cellText } from './text.ts';
import { compareTexts, textKey } from './textOrder.ts';
import type { TextKey } from './textOrder.ts';

export type SortKey = number | TextKey | null;

/** The value a cell is sorted by. Made once per record, so sorting 50,000 records does not format them again for each comparison. */
export function sortKey(field: Field, context: CellContext): (cell: StoredCell) => SortKey {
  const behaviour = behaviourOf(field, context);
  const shown = shownField(field, context);
  if (behaviour === 'option' && (shown?.type === 'singleSelect' || shown?.type === 'multiSelect')) {
    // Options sort in the order of the field settings, not by name.
    const order = new Map<unknown, number>(shown.options.options.map((option, index) => [option.id, index]));
    return (cell) => order.get(itemsOf(field, cell)[0]) ?? null;
  }
  if (behaviour === 'number') return (cell) => { const first = itemsOf(field, cell)[0]; return first === undefined ? null : Number(first); };
  if (behaviour === 'checkbox') return (cell) => (itemsOf(field, cell)[0] ? 1 : 0);
  if (behaviour === 'date' || behaviour === 'dateTime') return (cell) => { const at = Date.parse(String(itemsOf(field, cell)[0] ?? '')); return Number.isNaN(at) ? null : at; };
  return (cell) => textKey(isCellError(cell) ? '' : cellText(field, cell, context));
}

/** Ascending: blanks first. Turning the direction round turns blanks to the end. */
export function compareKeys(a: SortKey, b: SortKey): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) - Number(b);
  return compareTexts(a, b);
}
