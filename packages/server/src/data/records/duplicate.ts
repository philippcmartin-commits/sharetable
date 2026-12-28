import { AppError, READ_ONLY_TYPES } from '@sharetable/shared';
import type { Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import { uploaderOf } from '../attachments/waiting.ts';
import { MAX_ITEMS } from '../cells/validate.ts';
import { copyFile } from '../files/copies.ts';
import type { Room } from '../files/copies.ts';
import type { Gate } from '../gate.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { addRecord } from './create.ts';
import { reverseOf } from './links.ts';
import type { IdsInput } from './remove.ts';
import { openRequest } from './request.ts';
import type { WriteRequest } from './request.ts';
import { isKnownPerson } from './textLookups.ts';
import { visibleRecord } from './update.ts';
import type { Cells } from './values.ts';

export interface Copies {
  /** In the order of the request. */ ids: Id<'record'>[];
  /** Fields of which something the person can see didn't come along. */ leftOut: Id<'field'>[];
  /** The content of these files follows after the COMMIT. */ files: string[];
}

/**
 * Copies of records, inside a transaction that is already open: every value the person can read and write. The other fields begin as in any new record,
 * so nothing of a hidden one is given away. Comments and the history stay with the original. A record that can be linked only once stays linked to the original.
 */
export function duplicateIn(stage: Stage, gate: Gate, { tableId, ids }: IdsInput, room: Room): Copies {
  const request = openRequest(stage, gate, tableId, ['record.create']);
  // Before the first copy, so that one of them can't make another record visible.
  const originals = [...new Set(ids)].map((id, index) => visibleRecord(request, id, ['ids', index]));
  const fields = fieldsToCopy(request);
  const leftOut = new Set<Id<'field'>>();
  const files: string[] = [];
  const copies = originals.map((original, index) => {
    const cells: Cells = new Map();
    for (const field of fields) {
      const before = original.cells[field.id] ?? null;
      const { cell, isShort } = copyOf(request, field, before);
      cells.set(field.id, cell);
      if (isShort) leftOut.add(field.id);
    }
    const id = addRecord(request, cells, ['ids', index]);
    for (const field of fields) if (field.type === 'attachment') files.push(...copyFiles(request, room, original, id, field.id, leftOut));
    return id;
  });
  return { ids: copies, leftOut: [...leftOut], files };
}

function fieldsToCopy({ gate, table, sight }: WriteRequest): Field[] {
  const settable = table.fields.filter((field) => !READ_ONLY_TYPES.has(field.type) && sight.field(table.id, field.id) !== 'hidden');
  const mine = settable.filter((field) => sight.field(table.id, field.id) === 'editable');
  // Half a copy would look like a whole one there: nobody can open the table and fill in the rest.
  if (gate.door.via === 'page' && mine.length < settable.length) throw new AppError('notAllowed', 'Not every field of this page can be filled in here');
  return mine;
}

/** What a new record may be given of this cell. `isShort`: less than the person sees in the original. */
function copyOf(request: WriteRequest, field: Field, cell: StoredCell): { cell: StoredCell; isShort: boolean } {
  const { stage, gate } = request;
  switch (field.type) {
    // Afterwards, because a file belongs to one record.
    case 'attachment': return { cell: null, isShort: false };
    case 'link': return linksOf(request, field, (cell ?? []) as Id<'record'>[]);
    case 'singleUser': case 'multiUser': {
      const all = [cell ?? []].flat() as Id<'user'>[];
      const known = all.filter((id) => isKnownPerson(stage, gate, id));
      return { cell: field.type === 'multiUser' ? known : known[0] ?? null, isShort: known.length < all.length };
    }
    default: return { cell, isShort: false };
  }
}
function linksOf({ stage, sight }: WriteRequest, field: LinkField, ids: readonly Id<'record'>[]): { cell: StoredCell; isShort: boolean } {
  const seen = ids.filter((id) => { const linked = stage.record(field.options.tableId, id); return linked !== undefined && sight.link(linked); });
  // The link would move from the original to the copy.
  if (reverseOf(stage, field)?.options.single) return { cell: [], isShort: seen.length > 0 };
  const offered = seen.filter((id) => { const linked = stage.record(field.options.tableId, id); return linked !== undefined && sight.offered(field, linked); }).slice(0, MAX_ITEMS);
  return { cell: offered, isShort: offered.length < seen.length };
}
function copyFiles({ stage, gate }: WriteRequest, room: Room, original: StoredRecord, recordId: Id<'record'>, fieldId: Id<'field'>, leftOut: Set<Id<'field'>>): string[] {
  const before = (original.cells[fieldId] ?? []) as Id<'attachment'>[];
  if (before.length === 0) return [];
  const copies = before.flatMap((id) => copyFile(stage.db, room, id, { recordId, fieldId, by: uploaderOf(gate) ?? gate.cause.userId, at: stage.now }) ?? []);
  if (copies.length < before.length) leftOut.add(fieldId);
  stage.setCell(original.tableId, recordId, fieldId, copies.map(({ id }) => id), true);
  return copies.map(({ storageName }) => storageName);
}
