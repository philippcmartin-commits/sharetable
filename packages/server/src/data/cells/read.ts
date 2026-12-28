import type { CellError, Field, Id, LookupItem, ReadCell, StoredCell } from '@sharetable/shared';
import { isCellError, isEmptyCell, shownField } from './context.ts';
import type { CellContext } from './context.ts';
import { toldError } from '../../formula/messages.ts';

/** Address of a file. The route behind it checks access to record and field again. */
export type FileUrl = (id: Id<'attachment'>) => string;

/** The cell as the API, scripts and automations get it: options and people with names instead of bare IDs. */
export function readCell(field: Field, cell: StoredCell, context: CellContext, fileUrl: FileUrl): ReadCell {
  if (field.type === 'checkbox') return cell === true;
  if (field.type === 'count') return typeof cell === 'number' ? cell : 0;
  if (isEmptyCell(cell)) return null;
  if (isCellError(cell)) return toldError(cell as CellError) as ReadCell;
  if (field.type === 'lookup') {
    const shown = shownField(field, context);
    if (!shown) return null;
    return (cell as LookupItem[]).map((item) => ({ linkedRecordId: item.recordId, value: readValue(shown, item.value as StoredCell, context, fileUrl) })) as ReadCell;
  }
  return readValue(field, cell, context, fileUrl);
}

function readValue(field: Field, cell: StoredCell, context: CellContext, fileUrl: FileUrl): ReadCell {
  if (isCellError(cell)) return toldError(cell as CellError) as ReadCell;
  const each = (one: (id: string) => unknown): ReadCell => {
    const found = [cell].flat().map((id) => one(String(id))).filter((value) => value !== null);
    return (Array.isArray(cell) ? found : found[0] ?? null) as ReadCell;
  };
  switch (field.type) {
    case 'singleSelect': case 'multiSelect': return each((id) => field.options.options.find((option) => option.id === id) ?? null);
    case 'singleUser': case 'multiUser': case 'createdBy': case 'modifiedBy':
      return each((id) => { return { id, name: context.user(id as Id<'user'>)?.name ?? '' }; });
    case 'link': return each((id) => ({ id, name: context.linkName(id as Id<'record'>) }));
    case 'attachment': return each((id) => {
      const file = context.file(id as Id<'attachment'>);
      return file ? { id, filename: file.filename, type: file.mediaType, size: file.size, url: fileUrl(id as Id<'attachment'>) } : null;
    });
    default: return cell as ReadCell;
  }
}
