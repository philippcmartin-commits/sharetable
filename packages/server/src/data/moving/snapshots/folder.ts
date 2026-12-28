import { mkdir, readdir, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { isId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { StorageUse } from '../../files/storage.ts';
import type { Database } from '../../../db/open.ts';
import { MoveEnded } from '../progress.ts';
import { SealedReader, SealedWriter } from './sealed.ts';

/** What stays free on the disk whatever happens, because a full one stops the whole server. */
export const DISK_RESERVE = 1_000_000_000;
/** How often the disk is asked while a file grows. */
const ASK_AGAIN = 50_000_000;

/** The folder with the sealed files. Each has the ID of its snapshot as its name, which is never taken from a request without a look into the database. */
export class SnapshotFolder {
  readonly #folder: string;
  readonly #key: Buffer;
  /** Bytes. */ readonly #freeDisk: () => Promise<number>;
  constructor(folder: string, installationKey: Buffer, freeDisk?: () => Promise<number>) {
    this.#folder = folder;
    this.#key = installationKey;
    this.#freeDisk = freeDisk ?? (async () => { const { bavail, bsize } = await statfs(folder); return bavail * bsize; });
  }
  #path(id: Id<'snapshot'>): string {
    if (!isId('snapshot', id)) throw new Error('Not the ID of a snapshot');
    return join(this.#folder, id);
  }
  /** `needed`: about how much the work will take. */
  async needDisk(needed: number): Promise<void> {
    await mkdir(this.#folder, { recursive: true });
    if (await this.#freeDisk() < DISK_RESERVE + needed) throw new MoveEnded('noSpace');
  }
  /** Writes a whole file and returns its size. Nothing is left if it fails. What it takes counts as used storage from the first byte. */
  async write(id: Id<'snapshot'>, storage: { use: StorageUse; db: Database; bytes: number }, work: (writer: SealedWriter) => Promise<void>): Promise<number> {
    const { use, db, bytes: limit } = storage;
    const free = use.free(db, limit);
    if (free() <= 0) throw new MoveEnded('noSpace');
    let [taken, asked] = [0, 0];
    const room = async (bytes: number): Promise<void> => {
      taken += bytes;
      use.begin(bytes);
      if (free() < 0) throw new MoveEnded('noSpace');
      if (taken - asked > ASK_AGAIN) { asked = taken; await this.needDisk(0); }
    };
    let stored = 0;
    let writer: SealedWriter | null = null;
    try {
      writer = await SealedWriter.create(this.#path(id), this.#key, id, room);
      await work(writer);
      return stored = await writer.finish();
    } catch (error) {
      await writer?.discard();
      throw error;
    } finally { use.end(taken, stored); }
  }
  open(id: Id<'snapshot'>): Promise<SealedReader> { return SealedReader.open(this.#path(id), this.#key, id); }
  async remove(id: Id<'snapshot'>): Promise<void> { await rm(this.#path(id), { force: true }); }

  /** Removes what no snapshot has. Only while none is being written. */
  async removeStrays(isKnown: (id: string) => boolean): Promise<void> {
    const names = await readdir(this.#folder).catch((error: unknown) => { if ((error as { code?: string }).code === 'ENOENT') return []; throw error; });
    for (const name of names) if (isId('snapshot', name.replace(/\.part$/, '')) && (name.endsWith('.part') || !isKnown(name))) await rm(join(this.#folder, name), { force: true });
  }
}
