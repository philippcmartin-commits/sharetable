import type { Id } from '@toastable/shared';
import { inPassingTransaction, inTransaction, passingToDisk } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import type { FileFolder } from '../../files/folder.ts';
import { picturesOf } from '../../looks/rows.ts';
import { prepared } from '../../memory/statements.ts';
import { Pace } from '../pace.ts';

/** Some at a time. Links first and in their own order, because the records would take theirs along from all over the file. */
const MANY = [
  `DELETE FROM links WHERE (link_field_id, from_record_id, to_record_id) IN (SELECT l.link_field_id, l.from_record_id, l.to_record_id FROM tables t JOIN fields f ON f.table_id = t.id
    JOIN links l ON l.link_field_id = f.id WHERE t.base_id = ? LIMIT ?)`,
  'DELETE FROM records WHERE id IN (SELECT r.id FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ? LIMIT ?)',
] as const;
/** From the inside out. Links, files, rules and what else hangs on a row go with it. */
const ROWS = [
  'DELETE FROM extension_places WHERE base_id = ?',
  'DELETE FROM pages WHERE interface_id IN (SELECT id FROM interfaces WHERE base_id = ?)', 'DELETE FROM interfaces WHERE base_id = ?',
  'DELETE FROM automation_versions WHERE automation_id IN (SELECT id FROM automations WHERE base_id = ?)', 'DELETE FROM automations WHERE base_id = ?',
  'DELETE FROM views WHERE table_id IN (SELECT id FROM tables WHERE base_id = ?)', 'DELETE FROM fields WHERE table_id IN (SELECT id FROM tables WHERE base_id = ?)',
  'DELETE FROM tables WHERE base_id = ?', 'DELETE FROM bases WHERE id = ?',
] as const;

export const arrivingBases = (db: Database): Id<'base'>[] => prepared(db, 'SELECT id FROM bases WHERE arriving = 1').all().map((row) => row['id'] as Id<'base'>);

/**
 * Takes away everything of a base that did not arrive. Files first and the base last, so that whatever is left after a crash is still found by it.
 * One that is there for everybody is never touched.
 */
export async function removeArriving(db: Database, files: FileFolder, baseId: Id<'base'>): Promise<void> {
  if (!prepared(db, 'SELECT 1 FROM bases WHERE id = ? AND arriving = 1').get(baseId)) return;
  for (;;) {
    const some = prepared(db, 'SELECT a.id, a.storage_name FROM attachments a JOIN fields f ON f.id = a.field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ? LIMIT 200').all(baseId);
    if (some.length === 0) break;
    for (const row of some) await files.remove(String(row['storage_name']));
    inTransaction(db, () => { for (const row of some) prepared(db, 'DELETE FROM attachments WHERE id = ?').run(row['id'] as string); });
  }
  for (const { storageName } of picturesOf(db, baseId)) await files.remove(storageName);
  for (const sql of MANY) {
    const pace = new Pace(500, 5000, 500);
    for (let isMore = true; isMore;) isMore = await pace.piece((size) => inPassingTransaction(db, () => Number(prepared(db, sql).run(baseId, size).changes) > 0));
  }
  await passingToDisk(db);
  inTransaction(db, () => { for (const sql of ROWS) prepared(db, sql).run(baseId); });
}
