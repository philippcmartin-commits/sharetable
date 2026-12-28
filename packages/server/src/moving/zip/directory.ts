import type { FileHandle } from 'node:fs/promises';
import { phrase } from '@sharetable/shared';
import { BrokenZip, CENTRAL, CENTRAL_BYTES, DEFLATED, END, END_BYTES, FAR_END, FAR_END_BYTES, FLAGS, LOCAL, LOCAL_BYTES, MOST_BYTES, MOST_ENTRIES, MOST_PACKED, PACKED_FREELY, STORED } from './format.ts';
import { keyOf, nameFrom, plainPath } from './names.ts';

export interface ZipEntry { path: string; isFolder: boolean; method: number; /** As it stands in the ZIP file. */ packed: number; size: number; crc: number; /** Where its bytes begin. */ start: number }

const LONGEST_COMMENT = 0xffff;
const LONGEST_DIRECTORY = 32_000_000;
/** Kinds of files in Unix. Everything but a plain file and a folder is a link or a device. */
const [KIND, PLAIN, FOLDER] = [0o170000, 0o100000, 0o040000];
/** Windows: the entry leads to somewhere else. */ const REPARSE = 0x400;
const MOST_AT_ONCE = 200;

const cutOff = (): BrokenZip => new BrokenZip(phrase('This is not a ZIP file, or a part of it is missing'));
const tooLarge = (): BrokenZip => new BrokenZip(phrase('This ZIP file is larger than ShareTable reads: at most 4 GB and 65,534 entries'));

async function bytesAt(file: FileHandle, start: number, length: number): Promise<Buffer> {
  const bytes = Buffer.alloc(length);
  let done = 0;
  while (done < length) {
    const { bytesRead } = await file.read(bytes, done, length - done, start + done);
    if (bytesRead === 0) throw cutOff();
    done += bytesRead;
  }
  return bytes;
}

/**
 * All entries of a ZIP file, checked. Only the directory at its end counts, and what stands in front of each entry has to say the same: otherwise two
 * programs could read two different things out of one file. No two entries may share bytes, which is how a small file becomes an endless one.
 */
export async function readDirectory(file: FileHandle, check: () => void = () => undefined): Promise<ZipEntry[]> {
  const { size } = await file.stat();
  const { count, start, length } = await findEnd(file, size);
  if (length > LONGEST_DIRECTORY) throw tooLarge();
  const directory = await bytesAt(file, start, length);
  const seen = new Set<string>();
  const found: Listed[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    const one = listedAt(directory, at);
    at = one.next;
    const key = keyOf(one.path);
    if (seen.has(key)) throw new BrokenZip(phrase('The ZIP file has two entries with the same name'));
    seen.add(key);
    found.push(one);
  }
  if (at !== length) throw new BrokenZip(phrase('The directory of the ZIP file does not fit its number of entries'));
  const entries: ZipEntry[] = [];
  for (let from = 0; from < found.length; from += MOST_AT_ONCE) {
    check();
    entries.push(...await Promise.all(found.slice(from, from + MOST_AT_ONCE).map((one) => withStart(file, one, start))));
  }
  needApart(found.map((one, index) => ({ from: one.offset, to: entries[index]!.start + one.packed })));
  return entries;
}

/** The end of the directory. A comment can follow it, and in there could stand another one: then nobody knows which is meant. */
async function findEnd(file: FileHandle, size: number): Promise<{ count: number; start: number; length: number }> {
  if (size < END_BYTES) throw cutOff();
  const from = Math.max(0, size - END_BYTES - LONGEST_COMMENT);
  const tail = await bytesAt(file, from, size - from);
  const places: number[] = [];
  for (let at = tail.indexOf('PK\x05\x06', 0, 'latin1'); at >= 0; at = tail.indexOf('PK\x05\x06', at + 1, 'latin1')) places.push(at);
  const at = places.find((place) => place + END_BYTES <= tail.length && tail.readUInt32LE(place) === END && place + END_BYTES + tail.readUInt16LE(place + 20) === tail.length);
  if (at === undefined) throw cutOff();
  if (at !== places.at(-1)) throw new BrokenZip(phrase('The ZIP file has a second directory in its comment'));
  const [disk, firstDisk, here, count] = [4, 6, 8, 10].map((place) => tail.readUInt16LE(at + place)) as [number, number, number, number];
  const [length, start] = [tail.readUInt32LE(at + 12), tail.readUInt32LE(at + 16)];
  if ([here, count].some((one) => one > MOST_ENTRIES) || [length, start].some((one) => one > MOST_BYTES)) throw tooLarge();
  if (at >= FAR_END_BYTES && tail.readUInt32LE(at - FAR_END_BYTES) === FAR_END) throw tooLarge();
  if (disk !== 0 || firstDisk !== 0 || here !== count) throw new BrokenZip(phrase('This ZIP file is one part of several. Put them together into one first'));
  if (start + length !== from + at) throw new BrokenZip(phrase('The directory of the ZIP file is not where it should be. A part is missing, or something was put in front'));
  return { count, start, length };
}

interface Listed extends Omit<ZipEntry, 'start'> { offset: number; flags: number; name: Buffer; next: number }
function listedAt(directory: Buffer, at: number): Listed {
  const broken = new BrokenZip(phrase('The directory of the ZIP file is damaged'));
  if (at + CENTRAL_BYTES > directory.length || directory.readUInt32LE(at) !== CENTRAL) throw broken;
  const flags = directory.readUInt16LE(at + 8);
  const method = directory.readUInt16LE(at + 10);
  const [crc, packed, size] = [16, 20, 24].map((place) => directory.readUInt32LE(at + place)) as [number, number, number];
  const [nameLength, more, comment] = [28, 30, 32].map((place) => directory.readUInt16LE(at + place)) as [number, number, number];
  const attributes = directory.readUInt32LE(at + 38);
  const offset = directory.readUInt32LE(at + 42);
  const next = at + CENTRAL_BYTES + nameLength + more + comment;
  if (next > directory.length) throw broken;
  const name = directory.subarray(at + CENTRAL_BYTES, at + CENTRAL_BYTES + nameLength);
  const path = plainPath(nameFrom(name));
  if ([packed, size, offset].some((one) => one > MOST_BYTES)) throw tooLarge();
  if (flags & (FLAGS.encrypted | FLAGS.stronglyEncrypted | FLAGS.hiddenHeaders)) throw new BrokenZip(phrase('This ZIP file is protected with a password. Make one without'));
  if (flags & FLAGS.patched || (method !== STORED && method !== DEFLATED)) throw new BrokenZip(phrase('This ZIP file is packed in a way that ShareTable does not read. Make a usual one (“Deflate”)'));
  const kind = (attributes >>> 16) & KIND;
  if (![0, PLAIN, FOLDER].includes(kind) || attributes & REPARSE) throw new BrokenZip(phrase('The ZIP file has a link in it, and a link could lead anywhere'));
  const isFolder = path.endsWith('/') || path === '';
  if ((isFolder && size > 0) || (method === STORED && packed !== size)) throw broken;
  if (size > PACKED_FREELY && size / Math.max(1, packed) > MOST_PACKED) throw new BrokenZip(phrase('Something in the ZIP file becomes far larger than it is when it is unpacked'));
  return { path, isFolder, method, packed, size, crc, offset, flags, name, next };
}

async function withStart(file: FileHandle, { path, isFolder, method, packed, size, crc, offset, flags, name }: Listed, directory: number): Promise<ZipEntry> {
  const differs = new BrokenZip(phrase('An entry of the ZIP file is not what its directory says'));
  if (offset + LOCAL_BYTES + name.length > directory) throw differs;
  const head = await bytesAt(file, offset, LOCAL_BYTES + name.length);
  const there = head.readUInt16LE(6);
  if (head.readUInt32LE(0) !== LOCAL || head.readUInt16LE(8) !== method || head.readUInt16LE(26) !== name.length || !head.subarray(LOCAL_BYTES).equals(name)) throw differs;
  if ((there ^ flags) & (FLAGS.encrypted | FLAGS.sizesAfter)) throw differs;
  // Some programs only know the sizes once they are done, and write them behind.
  const same = [crc, packed, size].every((one, index) => head.readUInt32LE(14 + index * 4) === one);
  if (!same && !(flags & FLAGS.sizesAfter)) throw differs;
  const start = offset + LOCAL_BYTES + name.length + head.readUInt16LE(28);
  if (start + packed > directory) throw differs;
  return { path, isFolder, method, packed, size, crc, start };
}

function needApart(ranges: { from: number; to: number }[]): void {
  ranges.sort((one, other) => one.from - other.from);
  for (const [index, { from }] of ranges.entries()) if (index > 0 && from < ranges[index - 1]!.to) throw new BrokenZip(phrase('Two entries of the ZIP file use the same bytes'));
}
