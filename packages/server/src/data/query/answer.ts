import { AppError, asField, ROUTES } from '@toastable/shared';
import type { ApiRecord, Field, Id, ReadCell, StoredCell, StoredRecord } from '@toastable/shared';
import { readCell } from '../cells/read.ts';
import { doorQuery } from '../gate.ts';
import type { Gate } from '../gate.ts';
import type { Eyes } from './eyes.ts';

/** A record as this person gets it, with every asked field, empty ones as null. The caller has checked that the row is visible. */
export function apiRecord(eyes: Eyes, record: StoredRecord, columns: readonly Field[], names: boolean): ApiRecord {
  const hides = eyes.hides(record);
  const addresses = eyes.addresses(record);
  // The address of a button that isn't there could tell what a field says that nobody sees here.
  const buttons = addresses && hides ? Object.fromEntries(Object.entries(addresses).filter(([id]) => !hides.includes(asField(id)))) : addresses;
  const withheld = eyes.withheld(record);
  return {
    id: record.id, number: record.number, revision: record.revision, createdAt: record.createdAt,
    // fromEntries, because a field may be called "__proto__".
    fields: Object.fromEntries(columns.filter(({ id }) => !withheld.includes(id)).map((field) => [names ? field.name : field.id, shown(eyes, record, field, eyes.see(record, field))])),
    ...(buttons ? { buttons } : {}), ...(hides ? { hides } : {}),
  };
}

/** One value, now or from the history. `cell` is already reduced to what the person sees. */
export const shown = (eyes: Eyes, record: StoredRecord, field: Field, cell: StoredCell): ReadCell =>
  readCell(field, cell, eyes.context, (id) => fileUrl(eyes.stage.schema.id, record, field, id, eyes.door));

/** Files in a lookup get the address of the field that shows them, because the person may not be able to open the field they come from. The door is in it too. */
export function fileUrl(baseId: Id<'base'>, { tableId, id: recordId }: Pick<StoredRecord, 'tableId' | 'id'>, { id: fieldId }: Field, attachmentId: Id<'attachment'>, door: Gate['door'] = { via: 'base' }): string {
  const params: Record<string, string> = { baseId, tableId, recordId, fieldId, attachmentId };
  const query = doorQuery(door);
  return ROUTES.readAttachment.path.replace(/:(\w+)/g, (_, name: string) => params[name] ?? '') + (query && `?${query}`);
}

/** With names as keys, two fields of the same name would overwrite each other. */
export function mustHaveOwnNames(columns: readonly Field[]): void {
  if (new Set(columns.map((field) => field.name)).size < columns.length) throw new AppError('invalidRequest', 'Several fields have the same name. Ask for IDs instead.', { path: ['namesInAnswer'] });
}
