import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { link, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { AppError } from '@sharetable/shared';
import { SNIFF_BYTES, cleanFilename, detectType } from './detect.ts';

export interface SavedFile { storageName: string; filename: string; mediaType: string; size: number; sha256: string }

/** The disk has no second names for a file, or this file has as many as it can. */
const NO_SECOND_NAME: ReadonlySet<string> = new Set(['EPERM', 'EMLINK', 'EXDEV', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EINVAL', 'EISDIR', 'UNKNOWN']);

/**
 * A folder of files with random names, for attachments and exports. The name says nothing about the content and is never
 * taken from a request, so no request can reach another path.
 */
export class FileFolder {
  readonly #folder: string;
  readonly #link: typeof link;
  /** `linking`: for tests of a disk that can't do it. */
  constructor(folder: string, linking: typeof link = link) { this.#folder = folder; this.#link = linking; }

  #path(storageName: string): string {
    if (!/^[a-f0-9]{64}$/.test(storageName)) throw new Error('Not a storage name');
    return join(this.#folder, storageName.slice(0, 2), storageName);
  }
  /**
   * Writes to a temporary name first, so a broken upload never looks like a complete file. The content is on the disk before it gets its name:
   * the database row that follows survives a power cut, and must not point to an empty file.
   */
  async save(content: Readable | AsyncIterable<Uint8Array | string>, filename: string, maxBytes: number): Promise<SavedFile> {
    const storageName = FileFolder.newName();
    const path = this.#path(storageName);
    const temporary = `${path}.part`;
    await mkdir(join(this.#folder, storageName.slice(0, 2)), { recursive: true });
    const hash = createHash('sha256');
    const out = createWriteStream(temporary, { flags: 'wx', flush: true });
    const failed = new Promise<never>((_, reject) => { out.once('error', reject); });
    failed.catch(() => undefined);
    let size = 0;
    let start = Buffer.alloc(0);
    try {
      for await (const part of content) {
        const chunk = Buffer.from(part);
        size += chunk.length;
        if (size > maxBytes) throw new AppError('tooLarge', 'This file is too large');
        hash.update(chunk);
        if (start.length < SNIFF_BYTES) start = Buffer.concat([start, chunk]).subarray(0, SNIFF_BYTES);
        if (!out.write(chunk)) await Promise.race([new Promise((resolve) => { out.once('drain', resolve); }), failed]);
      }
      // Not the callback of `end`: it comes before the flush, which is part of closing.
      await Promise.race([new Promise<void>((resolve) => { out.once('close', resolve); out.end(); }), failed]);
      await rename(temporary, path);
    } catch (error) {
      await new Promise<void>((resolve) => { if (out.closed) resolve(); else { out.once('close', resolve); out.destroy(); } });
      await rm(temporary, { force: true });
      throw error;
    }
    const name = cleanFilename(filename);
    return { storageName, filename: name, mediaType: detectType(start, name), size, sha256: hash.digest('hex') };
  }
  /** For whoever has to write a row before the file is there. */ static newName(): string { return randomBytes(32).toString('hex'); }
  /**
   * The same content under a second name, without taking its place on the disk twice if the disk can do that. Each name can be removed without the other.
   * Both have the time of the first one, so a row has to name the new one before it is there, or the cleaning up takes it for something old. false: there is no such file.
   */
  async again(storageName: string, newName: string): Promise<boolean> {
    const [from, to] = [this.#path(storageName), this.#path(newName)];
    await mkdir(join(this.#folder, newName.slice(0, 2)), { recursive: true });
    try { await this.#link(from, to); return true; } catch (error) {
      const code = (error as { code?: string }).code ?? '';
      if (code === 'ENOENT') return false;
      if (!NO_SECOND_NAME.has(code)) throw error;
    }
    try {
      await pipeline(createReadStream(from), createWriteStream(`${to}.part`, { flags: 'wx', flush: true }));
      await rename(`${to}.part`, to);
      return true;
    } catch (error) { await rm(`${to}.part`, { force: true }); throw error; }
  }
  read(storageName: string): Readable { return createReadStream(this.#path(storageName)); }
  async has(storageName: string): Promise<boolean> { return (await stat(this.#path(storageName)).catch(() => null))?.isFile() ?? false; }
  /** null: it isn't there. */
  async open(storageName: string): Promise<Readable | null> { return await this.has(storageName) ? this.read(storageName) : null; }
  async remove(storageName: string): Promise<void> { await rm(this.#path(storageName), { force: true }); }

  /** Names of everything in the folder, for cleaning up. Unfinished files end with ".part". Anything that isn't ours is left out. */
  async *names(): AsyncGenerator<string> {
    for (const part of await entries(this.#folder)) {
      if (!/^[a-f0-9]{2}$/.test(part)) continue;
      for (const name of await entries(join(this.#folder, part))) if (/^[a-f0-9]{64}(\.part)?$/.test(name) && name.startsWith(part)) yield name;
    }
  }
  /** Removes one of `names` if nobody wrote to it since `beforeMs`. */
  removeOld(name: string, beforeMs: number): Promise<boolean> { return this.#removeIf(name, (writtenMs) => writtenMs < beforeMs); }
  /** Removes one of `names` if it was written after `sinceMs`. */
  removeNew(name: string, sinceMs: number): Promise<boolean> { return this.#removeIf(name, (writtenMs) => writtenMs >= sinceMs); }
  async #removeIf(name: string, isMeant: (writtenMs: number) => boolean): Promise<boolean> {
    const path = this.#path(name.replace(/\.part$/, '')) + (name.endsWith('.part') ? '.part' : '');
    if (!isMeant((await stat(path)).mtimeMs)) return false;
    await rm(path, { force: true });
    return true;
  }
}
/** A folder that isn't there yet is empty. */
async function entries(folder: string): Promise<string[]> {
  try { return await readdir(folder); } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return [];
    throw error;
  }
}
