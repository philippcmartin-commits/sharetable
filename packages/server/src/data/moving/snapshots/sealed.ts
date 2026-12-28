import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { open, rename, rm } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createGunzip, createGzip } from 'node:zlib';
import { BrokenParcel } from '../parcel/source.ts';

/**
 * One encrypted file with several named parts, written and read a piece at a time, however large it is:
 * "STSNAP01", 32 bytes salt, pieces, 16 bytes at the end that say where the list of parts begins and which piece that is.
 * A piece is its length (4 bytes), AES-256-GCM of at most 64 KiB, and the tag (16 bytes). The key belongs to this file alone, so the nonce is just the number of
 * the piece. Its place is bound in: which snapshot, which part, the how manieth in it, and whether it is the last. So nobody who can write to the disk can
 * leave a piece out, swap two, cut the end off or give one snapshot out as another.
 */
const MAGIC = Buffer.from('STSNAP01');
const [SALT, LENGTH, TAG, END, PIECE] = [32, 4, 16, 16, 65_536];
const LIST = '';
interface Part { name: string; at: number; first: number; pieces: number }

const keyFor = (installationKey: Buffer, salt: Buffer, id: string): Buffer => Buffer.from(hkdfSync('sha256', installationKey, salt, `snapshot ${id}`, 32));
function nonceOf(piece: number): Buffer { const nonce = Buffer.alloc(12); nonce.writeBigUInt64BE(BigInt(piece), 4); return nonce; }
const placeOf = (id: string, part: string, index: number, isLast: boolean): Buffer => Buffer.from(JSON.stringify([id, part, index, isLast]));

export class SealedWriter {
  readonly #file: FileHandle;
  readonly #path: string;
  readonly #id: string;
  readonly #key: Buffer;
  /** Told about every byte before it is written. Throws when there is no room. */ readonly #room: (bytes: number) => Promise<void>;
  readonly #parts: Part[] = [];
  #at = 0;
  #piece = 0;
  private constructor(file: FileHandle, path: string, id: string, key: Buffer, room: (bytes: number) => Promise<void>) { this.#file = file; this.#path = path; this.#id = id; this.#key = key; this.#room = room; }

  static async create(path: string, installationKey: Buffer, id: string, room: (bytes: number) => Promise<void> = () => Promise.resolve()): Promise<SealedWriter> {
    const salt = randomBytes(SALT);
    const writer = new SealedWriter(await open(`${path}.part`, 'wx'), path, id, keyFor(installationKey, salt, id), room);
    await writer.#write(Buffer.concat([MAGIC, salt]));
    return writer;
  }
  async #write(bytes: Buffer): Promise<void> {
    await this.#room(bytes.length);
    await this.#file.write(bytes, 0, bytes.length, this.#at);
    this.#at += bytes.length;
  }
  async #seal(part: string, index: number, isLast: boolean, content: Buffer): Promise<void> {
    const cipher = createCipheriv('aes-256-gcm', this.#key, nonceOf(this.#piece), { authTagLength: TAG });
    cipher.setAAD(placeOf(this.#id, part, index, isLast));
    const sealed = Buffer.concat([cipher.update(content), cipher.final()]);
    const length = Buffer.alloc(LENGTH);
    length.writeUInt32BE(sealed.length);
    this.#piece += 1;
    await this.#write(Buffer.concat([length, sealed, cipher.getAuthTag()]));
  }

  /** One part after the other, never two at once. */
  async part(name: string, content: AsyncIterable<string>): Promise<void> {
    const part: Part = { name, at: this.#at, first: this.#piece, pieces: 0 };
    let rest = Buffer.alloc(0);
    const zipped = Readable.from(content, { objectMode: true }).compose(createGzip());
    for await (const some of zipped) {
      rest = Buffer.concat([rest, some as Buffer]);
      // The last piece is only known at the end, so one always stays back.
      while (rest.length > PIECE) { await this.#seal(name, part.pieces, false, rest.subarray(0, PIECE)); part.pieces += 1; rest = rest.subarray(PIECE); }
    }
    await this.#seal(name, part.pieces, true, rest);
    part.pieces += 1;
    this.#parts.push(part);
  }
  /** On the disk before it gets its name. Returns the size. */
  async finish(): Promise<number> {
    const [at, piece] = [this.#at, this.#piece];
    const list = Buffer.from(JSON.stringify(this.#parts));
    for (let index = 0; index * PIECE < list.length; index += 1) await this.#seal(LIST, index, (index + 1) * PIECE >= list.length, list.subarray(index * PIECE, (index + 1) * PIECE));
    const end = Buffer.alloc(END);
    end.writeBigUInt64BE(BigInt(at));
    end.writeBigUInt64BE(BigInt(piece), 8);
    await this.#write(end);
    await this.#file.sync();
    await this.#file.close();
    await rename(`${this.#path}.part`, this.#path);
    return this.#at;
  }
  async discard(): Promise<void> {
    await this.#file.close().catch(() => undefined);
    await rm(`${this.#path}.part`, { force: true });
  }
}

export class SealedReader {
  readonly #file: FileHandle;
  readonly #id: string;
  readonly #key: Buffer;
  readonly #size: number;
  #parts = new Map<string, Part>();
  private constructor(file: FileHandle, id: string, key: Buffer, size: number) { this.#file = file; this.#id = id; this.#key = key; this.#size = size; }

  static async open(path: string, installationKey: Buffer, id: string): Promise<SealedReader> {
    const file = await open(path, 'r').catch((error: unknown) => { throw (error as { code?: string }).code === 'ENOENT' ? new BrokenParcel('The file of this snapshot is gone') : error; });
    try {
      const { size } = await file.stat();
      const start = await bytesAt(file, 0, MAGIC.length + SALT, size);
      if (!start.subarray(0, MAGIC.length).equals(MAGIC)) throw new BrokenParcel('This is no snapshot');
      const reader = new SealedReader(file, id, keyFor(installationKey, start.subarray(MAGIC.length), id), size);
      const end = await bytesAt(file, size - END, END, size);
      const list: Buffer[] = [];
      for await (const some of reader.#pieces({ name: LIST, at: Number(end.readBigUInt64BE()), first: Number(end.readBigUInt64BE(8)), pieces: Infinity })) list.push(some);
      reader.#parts = new Map((JSON.parse(Buffer.concat(list).toString('utf8')) as Part[]).map((part) => [part.name, part]));
      return reader;
    } catch (error) { await file.close(); throw error; }
  }
  /** Until the last piece, which says so itself. */
  async *#pieces({ name, at, first }: Part): AsyncGenerator<Buffer> {
    for (let index = 0, place = at, isLast = false; !isLast; index += 1) {
      const length = (await bytesAt(this.#file, place, LENGTH, this.#size)).readUInt32BE();
      if (length > PIECE) throw new BrokenParcel('This snapshot is damaged');
      const sealed = await bytesAt(this.#file, place + LENGTH, length + TAG, this.#size);
      const opened = this.#open(name, index, first + index, sealed);
      isLast = opened.isLast;
      place += LENGTH + length + TAG;
      yield opened.content;
    }
  }
  #open(part: string, index: number, piece: number, sealed: Buffer): { content: Buffer; isLast: boolean } {
    for (const isLast of [false, true]) {
      const decipher = createDecipheriv('aes-256-gcm', this.#key, nonceOf(piece), { authTagLength: TAG });
      decipher.setAAD(placeOf(this.#id, part, index, isLast));
      decipher.setAuthTag(sealed.subarray(sealed.length - TAG));
      try { return { content: Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - TAG)), decipher.final()]), isLast }; } catch { /* It may be the last one. */ }
    }
    throw new BrokenParcel('This snapshot is damaged, or it was made with another key');
  }

  /** null: there is no such part. */
  part(name: string): AsyncIterable<Uint8Array> | null {
    const part = this.#parts.get(name);
    return part ? Readable.from(this.#pieces(part)).compose(createGunzip()) as AsyncIterable<Uint8Array> : null;
  }
  async text(name: string, most: number): Promise<string> {
    const content = this.part(name);
    if (!content) throw new BrokenParcel('This snapshot is not complete');
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const some of content) { size += some.length; if (size > most) throw new BrokenParcel('This snapshot is too large'); parts.push(some); }
    return Buffer.concat(parts).toString('utf8');
  }
  async close(): Promise<void> { await this.#file.close(); }
}

async function bytesAt(file: FileHandle, at: number, length: number, size: number): Promise<Buffer> {
  if (!Number.isSafeInteger(at) || at < 0 || at + length > size) throw new BrokenParcel('This snapshot is damaged');
  const bytes = Buffer.alloc(length);
  const { bytesRead } = await file.read(bytes, 0, length, at);
  if (bytesRead < length) throw new BrokenParcel('This snapshot is damaged');
  return bytes;
}
