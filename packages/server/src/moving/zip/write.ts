import { createReadStream } from 'node:fs';
import { open, rm } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { pipeline } from 'node:stream';
import { crc32, createDeflateRaw } from 'node:zlib';
import { MoveEnded } from '../../data/moving/progress.ts';
import { CENTRAL, CENTRAL_BYTES, DEFLATED, END, END_BYTES, FLAGS, LOCAL, LOCAL_BYTES, MOST_BYTES, MOST_ENTRIES, MOST_PACKED, STORED } from './format.ts';

interface Written { name: Buffer; method: number; crc: number; packed: number; size: number; offset: number }
/** Version 2.0 can read it, and it was made on Unix: only then programs look at the rights below. */
const [NEEDED, MADE_BY] = [20, (3 << 8) | 20];
/** A plain file that its owner may change and everybody may read. */ const RIGHTS = (0o100644 << 16) >>> 0;

/** Writes a ZIP file in the usual form, piece by piece. `wrote` hears of every piece and can stop the work. */
export class ZipWriter {
  readonly #path: string;
  readonly #file: FileHandle;
  readonly #wrote: (bytes: number) => void;
  readonly #entries: Written[] = [];
  readonly #at: { time: number; date: number };
  #end = 0;
  private constructor(path: string, file: FileHandle, nowMs: number, wrote: (bytes: number) => void) {
    this.#path = path;
    this.#file = file;
    this.#wrote = wrote;
    const now = new Date(nowMs);
    this.#at = { time: (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1), date: ((now.getUTCFullYear() - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate() };
  }
  static async create(path: string, nowMs: number, wrote: (bytes: number) => void): Promise<ZipWriter> { return new ZipWriter(path, await open(path, 'wx'), nowMs, wrote); }

  /** From a file on the disk. One that is packed already, such as a picture, is taken as it is; so is one that would look like a trap because it gets so small. */
  async addFile(name: string, from: string, how: 'pack' | 'asItIs'): Promise<void> {
    const before = this.#end;
    const written = await this.add(name, createReadStream(from), how);
    if (written.size / Math.max(1, written.packed) <= MOST_PACKED) return;
    this.#entries.pop();
    this.#end = before;
    await this.add(name, createReadStream(from), 'asItIs');
  }
  async addText(name: string, text: string): Promise<void> { await this.add(name, [Buffer.from(text)], 'pack'); }

  /** Of a text that can get very small, use `addFile`. */
  async add(name: string, content: AsyncIterable<Buffer> | Iterable<Buffer>, how: 'pack' | 'asItIs'): Promise<Written> {
    const method = how === 'pack' ? DEFLATED : STORED;
    if (this.#entries.length >= MOST_ENTRIES) throw new MoveEnded('tooLarge');
    const entry: Written = { name: Buffer.from(name), method, crc: 0, packed: 0, size: 0, offset: this.#end };
    // The sizes are written once they are known.
    await this.#write(this.#head(entry));
    const counted = async function* counted(): AsyncGenerator<Buffer> { for await (const part of content) { entry.size += part.length; entry.crc = crc32(part, entry.crc); yield part; } };
    if (method === STORED) for await (const part of counted()) await this.#write(part);
    else {
      const deflate = createDeflateRaw();
      pipeline(counted(), deflate, () => undefined);
      for await (const part of deflate as AsyncIterable<Buffer>) await this.#write(part);
    }
    entry.packed = this.#end - entry.offset - LOCAL_BYTES - entry.name.length;
    if (entry.size > MOST_BYTES) throw new MoveEnded('tooLarge');
    await this.#file.write(this.#head(entry), 0, LOCAL_BYTES + entry.name.length, entry.offset);
    this.#entries.push(entry);
    return entry;
  }
  async #write(bytes: Buffer): Promise<void> {
    if (this.#end + bytes.length > MOST_BYTES) throw new MoveEnded('tooLarge');
    this.#wrote(bytes.length);
    for (let done = 0; done < bytes.length;) done += (await this.#file.write(bytes, done, bytes.length - done, this.#end + done)).bytesWritten;
    this.#end += bytes.length;
  }

  /** What stands in front of an entry, and nearly the same again in the directory. */
  #common(head: Buffer, at: number, { name, method, crc, packed, size }: Written): void {
    [NEEDED, FLAGS.utf8, method, this.#at.time, this.#at.date].forEach((value, index) => { head.writeUInt16LE(value, at + index * 2); });
    [crc, packed, size].forEach((value, index) => { head.writeUInt32LE(value, at + 10 + index * 4); });
    head.writeUInt16LE(name.length, at + 22);
  }
  #head(entry: Written): Buffer {
    const head = Buffer.alloc(LOCAL_BYTES);
    head.writeUInt32LE(LOCAL, 0);
    this.#common(head, 4, entry);
    return Buffer.concat([head, entry.name]);
  }
  #listed(entry: Written): Buffer {
    const head = Buffer.alloc(CENTRAL_BYTES);
    head.writeUInt32LE(CENTRAL, 0);
    head.writeUInt16LE(MADE_BY, 4);
    this.#common(head, 6, entry);
    head.writeUInt32LE(RIGHTS, 38);
    head.writeUInt32LE(entry.offset, 42);
    return Buffer.concat([head, entry.name]);
  }

  /** Writes the directory. Returns the size of the whole file, which is on the disk then. */
  async finish(): Promise<number> {
    const start = this.#end;
    await this.#write(Buffer.concat(this.#entries.map((entry) => this.#listed(entry))));
    const end = Buffer.alloc(END_BYTES);
    end.writeUInt32LE(END, 0);
    for (const at of [8, 10]) end.writeUInt16LE(this.#entries.length, at);
    end.writeUInt32LE(this.#end - start, 12);
    end.writeUInt32LE(start, 16);
    await this.#write(end);
    // An entry that was written a second time can have been longer before.
    await this.#file.truncate(this.#end);
    await this.#file.sync();
    await this.#file.close();
    return this.#end;
  }
  async discard(): Promise<void> {
    await this.#file.close().catch(() => undefined);
    await rm(this.#path, { force: true });
  }
}
