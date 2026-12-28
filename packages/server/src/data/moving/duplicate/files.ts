import { newId } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import { FileFolder } from '../../files/folder.ts';
import type { StorageUse } from '../../files/storage.ts';
import { prepared } from '../../memory/statements.ts';
import { MoveEnded } from '../progress.ts';

export interface FileParts { db: Database; files: FileFolder; use: StorageUse; storageBytes(): number }

/** Files of copied cells. Each gets a row of its own, so that it can go without the other, and the content is on the disk once if the disk can do that. */
export class CopiedFiles {
  readonly #parts: FileParts;
  readonly #still: Database;
  readonly #free: () => number;
  #waiting: { from: string; to: string }[] = [];
  constructor(parts: FileParts, still: Database) { this.#parts = parts; this.#still = still; this.#free = parts.use.free(parts.db, parts.storageBytes()); }

  /** Writes the rows, in the transaction that writes the cell. The files follow with `settle`: one without a row could be taken for something left over. */
  rows(ids: readonly Id<'attachment'>[], recordId: Id<'record'>, field: Field): Id<'attachment'>[] {
    const { db, use } = this.#parts;
    return ids.flatMap((old) => {
      const row = prepared(this.#still, 'SELECT storage_name, filename, media_type, size, sha256, uploaded_by, uploaded_at FROM attachments WHERE id = ?').get(old);
      if (!row) return [];
      const [id, to, size] = [newId('attachment'), FileFolder.newName(), Number(row['size'])];
      // Counted in full, as after a move to a disk that can't share it.
      if (size > this.#free()) throw new MoveEnded('noSpace');
      use.begin(size);
      use.end(size, size);
      prepared(db, 'INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_by, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, recordId, field.id, to, row['filename'] as string, row['media_type'] as string, size, row['sha256'] as string, row['uploaded_by'] as string | null, row['uploaded_at'] as string);
      this.#waiting.push({ from: String(row['storage_name']), to });
      return [id];
    });
  }
  /** After the COMMIT. A file that is missing for the original is missing for the copy too. */
  async settle(): Promise<void> {
    const waiting = this.#waiting;
    this.#waiting = [];
    for (const { from, to } of waiting) {
      try { await this.#parts.files.again(from, to); } catch (error) {
        if ((error as { code?: string }).code === 'ENOSPC') throw new MoveEnded('noSpace');
        throw error;
      }
    }
  }
}
