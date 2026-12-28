import { AppError, READ_ONLY_TYPES, newId } from '@sharetable/shared';
import type { Field, FieldDefault, Id, SavedField, StoredCell } from '@sharetable/shared';
import { inPassingTransaction, inTransaction, passingToDisk } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { savedAlone } from '../../../db/together.ts';
import type { FileFolder } from '../../files/folder.ts';
import { prepared } from '../../memory/statements.ts';
import type { RecordStore } from '../../records/store.ts';
import { insertField, nameWarnings } from '../../structure/fields.ts';
import { placeAfter } from '../../structure/order.ts';
import { freeName, missing } from '../../structure/request.ts';
import { Pace } from '../pace.ts';
import { StillBase } from '../pack/still.ts';
import { Renewal } from '../parcel/renew.ts';
import type { Progress } from '../progress.ts';
import { CopiedFiles } from './files.ts';
import type { FileParts } from './files.ts';
import { copyLinks } from './links.ts';
import { copiedCell, copiedDefault } from './records.ts';
import { copyFieldRules } from './rights.ts';
import { addOtherSide } from './table.ts';

export interface FieldRequest {
  baseId: Id<'base'>; tableId: Id<'table'>; fieldId: Id<'field'>; name: string;
  /** Throws if the person may not copy the field (any more). Asked again in the last transaction. */ need(): void;
}
interface Parts extends FileParts { store: RecordStore }

/**
 * Copies a field that people fill in, with its values as they are at one moment. The values are written in pieces, under the ID of a field that is arriving
 * and counts as deleted. The last transaction shows it, with the rules that the original has now.
 */
export async function duplicateField(parts: Parts, request: FieldRequest, progress: Progress): Promise<SavedField> {
  const { db, files, store } = parts;
  const { baseId, tableId, fieldId, need } = request;
  const still = StillBase.open(db, baseId);
  const [old, id] = [still?.schema.fields.get(fieldId), newId('field')];
  try {
    if (!still || !old) throw missing();
    if (READ_ONLY_TYPES.has(old.type)) throw new AppError('invalidValue', 'This field is filled in by the program, so there are no values to copy. Make a new field with the same settings');
    const renewal = new Renewal();
    if (old.type === 'singleSelect' || old.type === 'multiSelect') for (const option of old.options.options) renewal.know('option', option.id);
    const options = renewal.inside(old.options);
    const copy = { ...old, id, options: old.type === 'link' ? { ...options, side: 'from', reverseFieldId: null } : options } as Field;
    const cells = new Map<Id<'record'>, StoredCell>();
    // The entry in the audit log belongs to the moment the field is there.
    await savedAlone(async () => {
      begin(db, copy, copiedDefault(still.schema, old, renewal), new Date(store.nowMs).toISOString());
      if (old.type === 'link') await copyLinks(db, still.db, { from: old, to: id, mine: (one) => one, theirs: (one) => one }, progress);
      else await copyColumn(db, still.db, { from: old, to: copy }, renewal, new CopiedFiles(parts, still.db), progress, cells);
      await passingToDisk(db);
    });
    progress.check();
    return store.structure(baseId, (inside, now) => {
      need();
      const today = store.memory.schema(baseId)?.fields.get(fieldId);
      if (!today || JSON.stringify([today.type, today.options]) !== JSON.stringify([old.type, old.options])) throw new AppError('conflict', 'Somebody changed this field in the meantime. Try again');
      const shown = { ...copy, name: freeName(inside, 'fields', tableId, request.name) };
      prepared(inside, 'UPDATE fields SET deleted_at = NULL, arriving = 0, name = ? WHERE id = ?').run(shown.name, id);
      placeAfter(inside, 'fields', tableId, id, fieldId);
      const [copies, tables] = [new Map([[fieldId, id]]), [tableId]];
      if (old.type === 'link' && shown.type === 'link') {
        const name = String(prepared(inside, 'SELECT name FROM tables WHERE id = ?').get(tableId)?.['name']);
        const reverse = addOtherSide(inside, { baseId, old, copy: shown, name, now });
        if (reverse && old.options.reverseFieldId) { copies.set(old.options.reverseFieldId, reverse); tables.push(old.options.tableId); shown.options = { ...shown.options, reverseFieldId: reverse }; }
      }
      copyFieldRules(inside, copies, tables);
      return { value: { id, warnings: nameWarnings(inside, null, shown) }, arrived: new Map([...copies.values()].map((one) => [one, cells])) };
    });
  } catch (error) {
    await savedAlone(() => removeArrivingField(db, files, id));
    await passingToDisk(db);
    throw error;
  } finally { still?.close(); }
}

/** In its table from the start, because values and links need the field, but as one that nobody finds. */
function begin(db: Database, copy: Field, begins: FieldDefault | null, now: string): void {
  inTransaction(db, () => {
    // Two fields can't have one name, also not for a moment.
    insertField(db, { ...copy, name: copy.id }, now, begins);
    prepared(db, 'UPDATE fields SET deleted_at = ?, arriving = 1 WHERE id = ?').run(now, copy.id);
  });
}

/** Also for records in the trash, so that they come back with it. `cells`: gets what is written. */
async function copyColumn(db: Database, still: Database, pair: { from: Field; to: Field }, renewal: Renewal, files: CopiedFiles, progress: Progress, cells: Map<Id<'record'>, StoredCell>): Promise<void> {
  const pace = new Pace(200, 2000, 50);
  for (let after = Number.MIN_SAFE_INTEGER; ;) {
    progress.check();
    const count = await pace.piece((size) => {
      const rows = prepared(still, `SELECT id, number, cells -> ('$.' || ?1) AS cell FROM records WHERE table_id = ?2 AND number > ?3 ORDER BY number LIMIT ?4`).all(pair.from.id, pair.from.tableId, after, size);
      inPassingTransaction(db, () => {
        for (const row of rows) {
          const id = row['id'] as Id<'record'>;
          // One that was deleted for good meanwhile takes no files.
          if (row['cell'] === null || !prepared(db, 'SELECT 1 FROM records WHERE id = ?').get(id)) continue;
          const cell = copiedCell(JSON.parse(String(row['cell'])) as StoredCell, pair, id, renewal, files);
          if (cell === null) continue;
          prepared(db, "UPDATE records SET cells = json_set(cells, '$.' || ?1, json(?2)) WHERE id = ?3").run(pair.to.id, JSON.stringify(cell), id);
          cells.set(id, cell);
        }
      });
      after = Number(rows.at(-1)?.['number'] ?? after);
      return rows.length;
    });
    if (count === 0) return;
    await files.settle();
  }
}

export const arrivingFields = (db: Database): Id<'field'>[] => prepared(db, 'SELECT id FROM fields WHERE arriving = 1').all().map((row) => row['id'] as Id<'field'>);
/** Takes away everything of a field that did not arrive. Files first and the field last, so that whatever is left after a crash is still found by it. */
export async function removeArrivingField(db: Database, files: FileFolder, fieldId: Id<'field'>): Promise<void> {
  const field = prepared(db, 'SELECT table_id FROM fields WHERE id = ? AND arriving = 1').get(fieldId);
  if (!field) return;
  for (;;) {
    const some = prepared(db, 'SELECT id, storage_name FROM attachments WHERE field_id = ? LIMIT 200').all(fieldId);
    if (some.length === 0) break;
    for (const row of some) await files.remove(String(row['storage_name']));
    inTransaction(db, () => { for (const row of some) prepared(db, 'DELETE FROM attachments WHERE id = ?').run(row['id'] as string); });
  }
  const tableId = String(field['table_id']);
  const pace = new Pace(500, 5000, 500);
  const links = 'DELETE FROM links WHERE (link_field_id, from_record_id, to_record_id) IN (SELECT link_field_id, from_record_id, to_record_id FROM links WHERE link_field_id = ? LIMIT ?)';
  for (let isMore = true; isMore;) isMore = await pace.piece((size) => inPassingTransaction(db, () => Number(prepared(db, links).run(fieldId, size).changes) > 0));
  for (let last: number | null = Number.MIN_SAFE_INTEGER; last !== null;) {
    const after: number = last;
    last = await pace.piece((size) => inPassingTransaction(db, () => {
      const end = prepared(db, 'SELECT max(number) AS n FROM (SELECT number FROM records WHERE table_id = ? AND number > ? ORDER BY number LIMIT ?)').get(tableId, after, size)?.['n'];
      if (typeof end !== 'number') return null;
      prepared(db, "UPDATE records SET cells = json_remove(cells, '$.' || ?1) WHERE table_id = ?2 AND number > ?3 AND number <= ?4 AND cells -> ('$.' || ?1) IS NOT NULL").run(fieldId, tableId, after, end);
      return end;
    }));
  }
  inTransaction(db, () => { prepared(db, 'DELETE FROM fields WHERE id = ? AND arriving = 1').run(fieldId); });
}
