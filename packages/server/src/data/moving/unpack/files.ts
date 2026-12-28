import { newId, phrase } from '@sharetable/shared';
import type { Field, Id, ParcelFile } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import type { FileFolder, SavedFile } from '../../files/folder.ts';
import type { StorageUse } from '../../files/storage.ts';
import { prepared } from '../../memory/statements.ts';
import type { ParcelSource } from '../parcel/source.ts';
import { MoveEnded } from '../progress.ts';

interface Folders { db: Database; source: ParcelSource; files: FileFolder; use: StorageUse; storageBytes: number }
export interface CopiedFile extends SavedFile { id: Id<'attachment'> }

/**
 * Copies files into the storage. Until a row names one it is only in `fresh`, so that it can be removed if the work ends in between.
 * Every file gets its own copy, also one that several cells have, because each row belongs to one cell.
 */
export class ArrivingFiles {
  readonly #folders: Folders;
  readonly #fresh = new Set<CopiedFile>();
  readonly #free: () => number;
  constructor(folders: Folders) { this.#folders = folders; this.#free = folders.use.free(folders.db, folders.storageBytes); }

  /** A text says why it didn't come along. */
  async copy(one: ParcelFile): Promise<CopiedFile | string> {
    const { source, files, use } = this.#folders;
    // Not what the parcel says about the size: only a file that is really there takes room.
    if (one.size > this.#free()) throw new MoveEnded('noSpace');
    const content = await source.file(one);
    if (!content) return phrase('The file is not in the parcel');
    use.begin(one.size);
    let stored = 0;
    try {
      const saved = await this.#save(files, content, one);
      if (saved === null || saved.size !== one.size || saved.sha256 !== one.sha256) {
        if (saved) await files.remove(saved.storageName);
        return phrase('The file is damaged: its size or its checksum is not the one in the parcel');
      }
      stored = saved.size;
      const copied = { ...saved, id: newId('attachment') };
      this.#fresh.add(copied);
      return copied;
    } catch (error) {
      if ((error as { code?: string }).code === 'ENOSPC') throw new MoveEnded('noSpace');
      throw error;
    } finally { use.end(one.size, stored); }
  }
  /** null: longer than it says. */
  async #save(files: FileFolder, content: AsyncIterable<Uint8Array>, { filename, size }: ParcelFile): Promise<SavedFile | null> {
    try { return await files.save(content, filename, size); } catch (error) {
      if ((error as { code?: string }).code === 'tooLarge') return null;
      throw error;
    }
  }

  /** Inside the transaction that writes the record. */
  insert(file: CopiedFile, recordId: Id<'record'>, field: Field, by: Id<'user'> | null, at: string): void {
    prepared(this.#folders.db, 'INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_by, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(file.id, recordId, field.id, file.storageName, file.filename, file.mediaType, file.size, file.sha256, by, at);
  }
  /** After the COMMIT. */ kept(files: Iterable<CopiedFile>): void { for (const file of files) this.#fresh.delete(file); }
  /** Those that no row names. */
  async remove(files: Iterable<CopiedFile>): Promise<void> {
    for (const file of files) { await this.#folders.files.remove(file.storageName).catch(() => undefined); this.#fresh.delete(file); }
  }
  async removeFresh(): Promise<void> { await this.remove([...this.#fresh]); }
}
