import type { Field, StoredCell } from '@sharetable/shared';
import { isCellError, isEmptyCell, itemsOf, shownField } from '../../cells/context.ts';
import type { CellContext } from '../../cells/context.ts';

/**
 * A result as `shown` has it: names instead of IDs, and everything else as it is stored, without the look of the field.
 * null: empty. The same function writes it when packing and reads it again when comparing.
 */
export function plainOf(field: Field, cell: StoredCell, context: CellContext): string | string[] | null {
  if (isCellError(cell)) return '#ERROR';
  if (isEmptyCell(cell)) return null;
  const shown = shownField(field, context);
  if (!shown) return null;
  const one = (value: string | number | boolean): string => {
    switch (shown.type) {
      case 'singleSelect': case 'multiSelect': return shown.options.options.find((option) => option.id === value)?.name ?? '';
      case 'singleUser': case 'multiUser': case 'createdBy': case 'modifiedBy': return context.user(value as `usr${string}`)?.name ?? '';
      case 'link': return context.linkName(value as `rec${string}`);
      case 'attachment': return context.file(value as `att${string}`)?.filename ?? '';
      default: return String(value);
    }
  };
  if (Array.isArray(cell)) return itemsOf(field, cell).map(one);
  return typeof cell === 'object' ? null : one(cell);
}
