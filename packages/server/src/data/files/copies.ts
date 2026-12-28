import { AppError, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { FileFolder } from './folder.ts';
import type { StorageUse } from './storage.ts';

type FileId = Id<'attachment'>;
export interface FileParts { files: Pick<FileFolder, 'again' | 'has'>; use: StorageUse; storageBytes(): number }
/** What is left for one piece of work, because adding up all files for each of them would take long. */
export class Room {
  readonly #db: Database;
  readonly #parts: Pick<FileParts, 'use' | 'storageBytes'>;
  #left: number | null = null;
  constructor(db: Database, parts: Pick<FileParts, 'use' | 'storageBytes'>) { this.#db = db; this.#parts = parts; }
  /** Files count in full, as after a move to a disk that can't share them. */
  take(bytes: number): void {
    this.#left ??= this.#parts.use.free(this.#db, this.#parts.storageBytes())();
    if (bytes > this.#left) throw new AppError('tooLarge', 'There is no space left for files');
    this.#left -= bytes;
  }
}

/** `at`, `by`: when it came here and who brought it, if that is somebody else than for the first one. */
interface CopyPlace { recordId: Id<'record'>; fieldId: Id<'field'>; by: string | null; at?: string }
/**
 * A row for a copy of this file in another cell, inside the transaction that fills the cell. The content follows after the COMMIT with `linkEach`: a file without a row
 * could be taken for something left over. What is to follow stands in `sync_files`, so it follows after a crash too. null: there is no such file.
 */
export function copyFile(db: Database, room: Room, id: FileId, { recordId, fieldId, by, at }: CopyPlace): { id: FileId; storageName: string } | null {
  const row = prepared(db, 'SELECT storage_name, filename, media_type, size, sha256, uploaded_at FROM attachments WHERE id = ?').get(id);
  if (!row) return null;
  const [own, storageName, size] = [newId('attachment'), FileFolder.newName(), Number(row['size'])];
  room.take(size);
  prepared(db, 'INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_by, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(own, recordId, fieldId, storageName, String(row['filename']), String(row['media_type']), size, String(row['sha256']), by, at ?? String(row['uploaded_at']));
  // The first one may still be waiting for its content too.
  const from = prepared(db, 'SELECT from_name FROM sync_files WHERE storage_name = ?').get(String(row['storage_name']))?.['from_name'] ?? row['storage_name'];
  prepared(db, 'INSERT INTO sync_files (storage_name, from_name) VALUES (?, ?)').run(storageName, String(from));
  return { id: own, storageName };
}

/** Gives copies their content. One that fails doesn't keep the others waiting, and stays in the list for the next time. Answers what went wrong. */
export async function linkEach(db: Database, files: FileParts['files'], rows: readonly Row[]): Promise<unknown[]> {
  const failed: unknown[] = [];
  for (const row of rows) {
    const [to, from] = [String(row['storage_name']), String(row['from_name'])];
    try {
      await files.again(from, to).catch(async (error: unknown) => {
        // Somebody was here before a crash and did not get to say so.
        if ((error as { code?: string }).code !== 'EEXIST' || !await files.has(to)) throw error;
      });
      prepared(db, 'DELETE FROM sync_files WHERE storage_name = ?').run(to);
    } catch (error) { failed.push(error); }
  }
  return failed;
}
/** The same for copies that were just saved. */
export const linkNamed = (db: Database, files: FileParts['files'], storageNames: readonly string[]): Promise<unknown[]> =>
  linkEach(db, files, prepared(db, 'SELECT storage_name, from_name FROM sync_files WHERE storage_name IN (SELECT value FROM json_each(?))').all(JSON.stringify(storageNames)));
