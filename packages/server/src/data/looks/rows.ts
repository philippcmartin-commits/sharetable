import { AppError, picturesInLook } from '@toastable/shared';
import type { Id, Look } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { SavedFile } from '../files/folder.ts';
import { prepared } from '../memory/statements.ts';

/** An empty look is none. */
export const storedLook = (look: object | null | undefined): string | null => (look && Object.keys(look).length > 0 ? JSON.stringify(look) : null);
/** null: there is none, or a newer version wrote it. Then it looks as everything does. */
export const readLook = <T>(schema: { safeParse(value: unknown): { data?: T } }, stored: unknown): T | null =>
  (typeof stored === 'string' ? schema.safeParse(JSON.parse(stored)).data ?? null : null);

export type StoredPicture = Pick<SavedFile, 'storageName' | 'mediaType' | 'size' | 'sha256'> & { id: Id<'picture'> };
const pictureFrom = (row: Record<string, unknown>): StoredPicture => ({
  id: row['id'] as Id<'picture'>, storageName: String(row['storage_name']), mediaType: String(row['media_type']), size: Number(row['size']), sha256: String(row['sha256']),
});

export const pictureIn = (db: Database, baseId: Id<'base'>, id: Id<'picture'>): StoredPicture | null => {
  const row = prepared(db, 'SELECT * FROM pictures WHERE id = ? AND base_id = ?').get(id, baseId);
  return row ? pictureFrom(row) : null;
};
export const picturesOf = (db: Database, baseId: Id<'base'>): StoredPicture[] => prepared(db, 'SELECT * FROM pictures WHERE base_id = ? ORDER BY id').all(baseId).map(pictureFrom);

export function addPicture(db: Database, { id, storageName, mediaType, size, sha256 }: StoredPicture, { baseId, by, at }: { baseId: Id<'base'>; by: Id<'user'> | null; at: string }): void {
  prepared(db, 'INSERT INTO pictures (id, base_id, storage_name, media_type, size, sha256, uploaded_by, uploaded_at, unused_since) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, baseId, storageName, mediaType, size, sha256, by, at, at);
}

/** Before a look is saved. A picture belongs to one base, and one of another base is as unknown as one that never was. */
export function needOwnPictures(db: Database, baseId: Id<'base'>, look: Pick<Look, 'logo' | 'banner'> | null | undefined, path: (string | number)[]): void {
  if (picturesInLook(look).every((id) => pictureIn(db, baseId, id))) return;
  throw new AppError('invalidValue', 'This picture is not there any more. Upload it again', { path });
}

/** Every place where a look can stand, also in the trash, because it comes back with its pictures. A published copy of a form is one of them. */
const USED = `SELECT 1 WHERE EXISTS (SELECT 1 FROM bases WHERE id = ?1 AND instr(look, ?2) > 0)
  OR EXISTS (SELECT 1 FROM interfaces WHERE base_id = ?1 AND instr(look, ?2) > 0)
  OR EXISTS (SELECT 1 FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ?1 AND v.type = 'form' AND instr(v.config, ?2) > 0)
  OR EXISTS (SELECT 1 FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?1 AND (instr(p.draft, ?2) > 0 OR instr(p.published, ?2) > 0))
  OR EXISTS (SELECT 1 FROM form_links l JOIN views v ON v.id = l.form_id JOIN tables t ON t.id = v.table_id WHERE t.base_id = ?1 AND instr(l.form, ?2) > 0)
  OR EXISTS (SELECT 1 FROM form_links l JOIN pages p ON p.id = l.form_id JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?1 AND instr(l.form, ?2) > 0)`;
export const isUsed = (db: Database, baseId: Id<'base'>, id: Id<'picture'>): boolean => prepared(db, USED).get(baseId, id) !== undefined;
