import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { MoveEnded } from '../../../src/data/moving/progress.ts';
import { openParcel, unzipParcel } from '../../../src/moving/zip/parcel.ts';
import { ZipWriter } from '../../../src/moving/zip/write.ts';

const folder = mkdtempSync(join(tmpdir(), 'sharetable-zip-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });
const NOW = Date.parse('2026-12-26T10:30:00.000Z');
const file = (name: string, content: string | Buffer): string => { const path = join(folder, name); writeFileSync(path, content); return path; };
const FILE = 'files/0123456789abcdef';

it('writes what it can read again: text, noise, nothing at all, and names in any language', async () => {
  const [zip, noise] = [join(folder, 'one.zip'), randomBytes(300_000)];
  let told = 0;
  const writer = await ZipWriter.create(zip, NOW, (bytes) => { told += bytes; });
  await writer.addFile('records/tblAAAAAAAAAAAAAA.jsonl', file('a', '{"id":1}\n'.repeat(50)), 'pack');
  await writer.addFile(FILE, file('b', noise), 'asItIs');
  await writer.addFile('files/0123456789abcdee', file('c', ''), 'asItIs');
  await writer.addFile('records/tblBBBBBBBBBBBBBB.jsonl', file('d', ''), 'pack');
  await writer.addText('Lies mich – 読む.txt', 'Hallo');
  await writer.addText('parcel.json', '{"a":"ü"}');
  const size = await writer.finish();
  expect(readFileSync(zip)).toHaveLength(size);
  expect(told).toBe(size);
  await unzipParcel(await openParcel(zip), join(folder, 'one'), () => undefined);
  expect(readFileSync(join(folder, 'one', 'parcel.json'), 'utf8')).toBe('{"a":"ü"}');
  expect(readFileSync(join(folder, 'one', FILE)).equals(noise)).toBe(true);
  expect(readFileSync(join(folder, 'one', 'files/0123456789abcdee'))).toHaveLength(0);
  expect(readFileSync(join(folder, 'one', 'records/tblAAAAAAAAAAAAAA.jsonl'), 'utf8')).toHaveLength(450);
});
it('never writes something that looks like a bomb, or nobody could bring it back in', async () => {
  const zip = join(folder, 'two.zip');
  const writer = await ZipWriter.create(zip, NOW, () => undefined);
  await writer.addText('parcel.json', '{}');
  await writer.addFile('records/tblAAAAAAAAAAAAAA.jsonl', file('zeros', Buffer.alloc(12_000_000)), 'pack');
  await writer.addFile(FILE, file('after', 'after'), 'asItIs');
  await writer.finish();
  await unzipParcel(await openParcel(zip), join(folder, 'two'), () => undefined);
  expect(readFileSync(join(folder, 'two', 'records/tblAAAAAAAAAAAAAA.jsonl'))).toHaveLength(12_000_000);
  expect(readFileSync(join(folder, 'two', FILE), 'utf8')).toBe('after');
});
it('leaves nothing behind if the work is stopped', async () => {
  const zip = join(folder, 'three.zip');
  const writer = await ZipWriter.create(zip, NOW, (bytes) => { if (bytes > 1000) throw new MoveEnded('noSpace'); });
  await expect(writer.addFile(FILE, file('much', randomBytes(100_000)), 'asItIs')).rejects.toMatchObject({ why: 'noSpace' });
  await writer.discard();
  expect(existsSync(zip)).toBe(false);
});
