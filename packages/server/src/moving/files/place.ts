import { randomUUID } from 'node:crypto';
import { statfsSync } from 'node:fs';
import { mkdir, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { StorageUse } from '../../data/files/storage.ts';
import { MoveEnded } from '../../data/moving/progress.ts';
import { DISK_RESERVE } from '../../data/moving/snapshots/folder.ts';

/** How often the disk is asked while something is written. */
const ASK_AGAIN = 50_000_000;

interface PlaceParts {
  folder: string; /** The same one as for uploads. */ use: StorageUse; /** Counts what is used, and gives what is still free from then on. */ measure(): () => number;
  /** For tests. */ freeDisk?: (folder: string) => number;
}

/** The folder for whatever is on its way in or out. No row knows of it, so nothing in it is worth anything after a start. */
export class WorkPlace {
  readonly #parts: PlaceParts;
  constructor(parts: PlaceParts) { this.#parts = parts; }

  /** Before the server takes requests. */
  async empty(): Promise<void> {
    const { folder } = this.#parts;
    await mkdir(folder, { recursive: true });
    for (const name of await readdir(folder)) await rm(join(folder, name), { recursive: true, force: true, maxRetries: 3 });
  }
  /** A folder of its own for one piece of work. */
  async room(): Promise<Room> {
    const path = join(this.#parts.folder, randomUUID());
    await mkdir(path, { recursive: true });
    return new Room(path, this.#parts);
  }
}

/** What lies in it counts as used storage, as long as it is there. */
export class Room {
  readonly path: string;
  readonly #parts: PlaceParts;
  readonly #free: () => number;
  #bytes = 0;
  /** Bytes until the disk is asked again. */ #untilAsked = 0;
  constructor(path: string, parts: PlaceParts) {
    this.path = path;
    this.#parts = parts;
    this.#free = parts.measure();
  }
  get free(): number { return Math.max(0, this.#free()); }
  /** Before that much is written. */
  take(bytes: number): void {
    if (bytes > 0 && bytes > this.#free()) throw new MoveEnded('noSpace');
    if (this.#untilAsked < bytes) {
      // What the settings allow can be more than the disk has.
      const free = this.#parts.freeDisk?.(this.path) ?? (({ bavail, bsize }) => bavail * bsize)(statfsSync(this.path));
      if (free < DISK_RESERVE + bytes) throw new MoveEnded('noSpace');
      this.#untilAsked = ASK_AGAIN;
    }
    this.#untilAsked -= bytes;
    this.#parts.use.begin(bytes);
    this.#bytes += bytes;
  }
  /** Something in it is gone. */
  give(bytes: number): void { this.#parts.use.end(bytes, 0); this.#bytes -= bytes; }
  /** Removes one file that was written here. */
  async drop(path: string, bytes: number): Promise<void> { this.give(bytes); await rm(path, { force: true, maxRetries: 3 }); }
  /** Removes everything. Can be called twice. If Windows holds a file right now, the next start removes it. */
  async leave(): Promise<void> {
    this.give(this.#bytes);
    await rm(this.path, { recursive: true, force: true, maxRetries: 3 });
  }
}
