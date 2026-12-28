import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { copyFile, linkEach } from '../files/copies.ts';
import type { FileParts, Room } from '../files/copies.ts';
import { prepared } from '../memory/statements.ts';
import type { Sync } from './rows.ts';

type FileId = Id<'attachment'>;

/**
 * The list of files for the cell of the other side: those it has already stay, the others get a row of their own. The content follows with `linkFiles`.
 */
export function filesFor(db: Database, room: Room, place: { recordId: Id<'record'>; fieldId: Id<'field'> }, wanted: readonly FileId[], has: readonly FileId[], textOf: (id: FileId) => string): FileId[] {
  const left = [...has];
  return wanted.flatMap((id) => {
    const text = textOf(id);
    if (text === '') return [];
    const at = left.findIndex((one) => textOf(one) === text);
    if (at >= 0) return left.splice(at, 1);
    // Who uploaded it isn't said, because the people of the other base may not know them.
    const copy = copyFile(db, room, id, { ...place, by: null });
    return copy ? [copy.id] : [];
  });
}

/**
 * After the COMMIT, and at the start for those that a crash left over. Only the files in fields that this sync fills: a fault of the disk is a matter of the sync
 * it happens to. One that fails doesn't keep the others waiting. A file that is missing for the original is missing for the copy too.
 */
export async function linkFiles(db: Database, { files }: Pick<FileParts, 'files'>, { fields }: Pick<Sync, 'fields'>): Promise<void> {
  const filled = fields.flatMap(({ how, copyId, sourceId, goesBack }) => (how === 'files' ? [copyId, ...(goesBack ? [sourceId] : [])] : []));
  if (filled.length === 0) return;
  const failed = await linkEach(db, files, prepared(db, `SELECT f.storage_name, f.from_name FROM sync_files f CROSS JOIN attachments a ON a.storage_name = f.storage_name
    WHERE a.field_id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(filled)));
  if (failed.length > 0) throw failed[0];
}
const LEFT = `FROM sync_files WHERE NOT EXISTS (SELECT 1 FROM attachments a JOIN sync_fields s ON s.field_id = a.field_id OR (s.source_field_id = a.field_id AND s.goes_back = 1)
  WHERE a.storage_name = sync_files.storage_name)`;
export const hasLeftFiles = (db: Database): boolean => prepared(db, `SELECT 1 ${LEFT} LIMIT 1`).get() !== undefined;
/** Files whose sync ended, or whose field is no longer in it, before they got their content. Answers what went wrong. */
export async function linkLeftFiles(db: Database, { files }: Pick<FileParts, 'files'>): Promise<unknown[]> {
  // Deleted for good meanwhile.
  prepared(db, 'DELETE FROM sync_files WHERE NOT EXISTS (SELECT 1 FROM attachments a WHERE a.storage_name = sync_files.storage_name)').run();
  return linkEach(db, files, prepared(db, `SELECT storage_name, from_name ${LEFT}`).all());
}
