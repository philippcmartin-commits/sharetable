import type { Field, StoredCell } from '@sharetable/shared';
import { isCellError, itemsOf, lookOf } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import { plainNumber, trusted } from '../cells/fullText.ts';
import { cellText, durationText } from '../cells/text.ts';

/**
 * A cell in a CSV file. Like `cellText`, but numbers keep all their digits and come without a currency sign, so that spreadsheet
 * programs and our own import read back exactly the number that is stored.
 */
export function exportText(field: Field, cell: StoredCell, context: CellContext): string {
  if (field.type === 'count') return typeof cell === 'number' ? String(cell) : '0';
  const shown = lookOf(field, context);
  if (!shown || cell === null || isCellError(cell)) return cellText(field, cell, context);
  const all = (text: (value: number) => string): string => itemsOf(field, cell).map((value) => (typeof value === 'number' ? text(value) : cellText(shown, value, context))).join(', ');
  switch (shown.type) {
    case 'number': case 'currency': case 'rating': case 'formula': case 'rollup': return all(plainNumber);
    case 'percent': return all((value) => `${plainNumber(trusted(value * 100))}%`);
    case 'duration': return all((value) => durationText(value, value % 60 === 0 ? shown.options.format : value % 1 !== 0 ? 'h:mm:ss.S' : shown.options.format === 'h:mm' ? 'h:mm:ss' : shown.options.format));
    default: return cellText(field, cell, context);
  }
}
