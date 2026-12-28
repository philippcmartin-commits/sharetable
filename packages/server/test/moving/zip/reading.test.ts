import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { openParcel, unzipParcel } from '../../../src/moving/zip/parcel.ts';
import { craft } from './craft.ts';
import type { Around, Crafted } from './craft.ts';
import { PROGRAMS } from './programs.ts';

const folder = mkdtempSync(join(tmpdir(), 'sharetable-zip-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });
let number = 0;
/** Reads it to the last byte. What is on the disk afterwards comes back. */
async function read(bytes: Buffer, wrote: (bytes: number) => void = () => undefined): Promise<Record<string, string>> {
  const place = join(folder, `${number += 1}`);
  writeFileSync(`${place}.zip`, bytes);
  await unzipParcel(await openParcel(`${place}.zip`), place, wrote);
  return Object.fromEntries(readdirSync(place, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => [one.name, readFileSync(join(one.parentPath, one.name), 'utf8')]));
}
const TABLE = 'tblAAAAAAAAAAAAAA.jsonl';
const good: Crafted[] = [{ name: 'parcel.json', text: '{"a":1}' }, { name: `records/${TABLE}`, text: '{"id":"x"}' }, { name: 'files/0123456789abcdef', text: 'hello', method: 0 }];
const inside = { 'parcel.json': '{"a":1}', [TABLE]: '{"id":"x"}', '0123456789abcdef': 'hello' };

describe('a ZIP file with a parcel', () => {
  it.each(Object.entries(PROGRAMS))('is read as %s makes it', async (_, bytes) => {
    const found = await read(Buffer.from(bytes, 'base64'));
    expect(Object.fromEntries(Object.entries(found).map(([name, text]) => [name, text.trim()]))).toEqual(inside);
  });
  it('is read as “zip” on Linux makes it, with its times and owners in front of each entry', async () => {
    const extra = Buffer.from('5554090003a5b6c7690000000075780b000104e803000004e8030000', 'hex');
    expect(await read(craft(good.map((one) => ({ ...one, extra, madeBy: (3 << 8) | 30, attributes: (0o100644 << 16) >>> 0 }))))).toEqual(inside);
  });
  it('may have a folder around it, “\\” in its names, and other things beside it', async () => {
    expect(await read(craft([{ name: 'My base/' }, ...good.map((one) => ({ ...one, name: `My base/${one.name}` })), { name: 'My base/README.md', text: 'x' }, { name: '__MACOSX/My base/._parcel.json', text: 'x' }]))).toEqual(inside);
    expect(await read(craft(good.map((one) => ({ ...one, name: one.name.replaceAll('/', '\\') }))))).toEqual(inside);
    expect(await read(craft(good.map((one) => ({ ...one, name: `./${one.name}` }))))).toEqual(inside);
  });
  it('may have a comment', async () => { expect(await read(craft(good, { comment: Buffer.from('made by hand') }))).toEqual(inside); });
  it('writes nothing to the disk that is no part of a parcel', async () => {
    const more = ['setup.exe', 'records/x.jsonl', 'records/deep/tblAAAAAAAAAAAAAA.jsonl', 'files/short', 'files/0123456789ABCDEF00', 'parcel.json.exe'].map((name) => ({ name, text: 'x' }));
    expect(await read(craft([...good, ...more]))).toEqual(inside);
  });
});

/** Names that could lead somewhere else, or onto something else. */
const NAMES = ['../parcel.json', 'files/../../x', '..\\x', 'a/..', '/etc/x', '\\x', '\\\\server\\x', 'C:/x', 'c:x', 'x:stream', 'a//b', 'con', 'files/NUL', 'com1.txt', 'a/aux.jsonl/b', 'parcel.json.', 'parcel.json ', 'files./x', 'a\0b', 'a\nb', '', '/', 'x'.repeat(1001)];
const link = { attributes: (0o120777 << 16) >>> 0, madeBy: 3 << 8 };
const HOSTILE: Record<string, [Crafted[], Around, RegExp]> = {
  ...Object.fromEntries(NAMES.map((name) => [`the name ${JSON.stringify(name.slice(0, 40))}`, [[...good, { name, text: 'x' }], {}, /name that is not allowed/]])),
  'a name twice': [[...good, { name: 'parcel.json', text: 'other' }], {}, /same name/],
  'a name twice, once in capitals': [[...good, { name: 'PARCEL.JSON', text: 'other' }], {}, /same name/],
  'a file and a folder with one name': [[...good, { name: 'parcel.json/' }], {}, /same name/],
  'a link': [[...good, { name: 'files/0123456789abcdee', text: '/etc/passwd', method: 0, ...link }], {}, /a link/],
  'a device': [[...good, { name: 'x', ...link, attributes: (0o060000 << 16) >>> 0 }], {}, /a link/],
  'a link of Windows': [[...good, { name: 'x', attributes: 0x400 }], {}, /a link/],
  'a wrong checksum': [[{ ...good[0]!, crc: 1 }, ...good.slice(1)], {}, /damaged/],
  'more in it than it says': [[{ ...good[0]!, size: 3 }, ...good.slice(1)], {}, /damaged/],
  'less in it than it says': [[{ ...good[0]!, size: 300 }, ...good.slice(1)], {}, /damaged/],
  'something behind the packed text': [[{ ...good[0]!, body: Buffer.concat([deflateRawSync('{"a":1}'), Buffer.from('more')]) }, ...good.slice(1)], {}, /damaged/],
  'packed text that is none': [[{ ...good[0]!, body: Buffer.from([7, 7, 7, 7]) }, ...good.slice(1)], {}, /damaged/],
  'packed text of no bytes': [[{ ...good[0]!, body: Buffer.alloc(0) }, ...good.slice(1)], {}, /damaged/],
  'other sizes for a stored entry': [[...good, { name: 'x', text: 'abc', method: 0, size: 5 }], {}, /damaged/],
  'text in a folder': [[...good, { name: 'x/', text: 'abc' }], {}, /damaged/],
  'another name in front of the entry': [[{ ...good[0]!, local: { name: 'parcel.jsom' } }, ...good.slice(1)], {}, /not what its directory says/],
  'another size in front of the entry': [[{ ...good[0]!, local: { size: 9 } }, ...good.slice(1)], {}, /not what its directory says/],
  'another way of packing in front of the entry': [[{ ...good[0]!, local: { method: 0 } }, ...good.slice(1)], {}, /not what its directory says/],
  'an entry that begins behind the end': [[...good, { name: 'x', offset: 99_999 }], {}, /not what its directory says/],
  'a password': [[{ ...good[0]!, flags: 1 }, ...good.slice(1)], {}, /password/],
  'another way of packing': [[{ ...good[0]!, method: 12 }, ...good.slice(1)], {}, /does not read/],
  'something in front of it': [good, { before: Buffer.from('MZ'), start: 0 }, /not where it should be/],
  'something between the directory and its end': [good, { gap: Buffer.from('xx') }, /not where it should be/],
  'more entries than there are': [good, { count: 4 }, /damaged/],
  'fewer entries than there are': [good, { count: 2 }, /does not fit its number/],
  'a million entries': [good, { count: 1_000_000 }, /larger than ShareTable reads/],
  'a directory beyond 4 GB': [good, { start: 0xffff_ffff }, /larger than ShareTable reads/],
  'an entry beyond 4 GB': [[...good, { name: 'x', size: 0xffff_ffff }], {}, /larger than ShareTable reads/],
  'the first of several parts': [good, { disk: 1 }, /one part of several/],
  'another directory in its comment': [good, { comment: craft([{ name: 'parcel.json', text: '{"b":2}' }]) }, /second directory/],
  'no parcel': [[{ name: 'letter.txt', text: 'x' }], {}, /no parcel\.json/],
  'a spreadsheet': [[{ name: 'xl/workbook.xml', text: '<x/>' }], {}, /as a CSV file/],
  'two parcels': [[{ name: 'a/parcel.json', text: '1' }, { name: 'b/parcel.json', text: '1' }], {}, /several parcels/],
};
/** Many at once, or it would take ten seconds. */
async function everyByte(whole: Buffer, work: (at: number) => Promise<void>): Promise<void> {
  for (let from = 0; from < whole.length; from += 50) await Promise.all(Array.from({ length: Math.min(50, whole.length - from) }, (_, index) => work(from + index)));
}
describe('a ZIP file that is broken or made to do harm is refused:', () => {
  it.each(Object.entries(HOSTILE))('%s', async (_, [entries, around, why]) => { await expect(read(craft(entries, around))).rejects.toThrow(why); });

  it('entries that share their bytes', async () => {
    // The second one points into the middle of the first, where a whole entry stands.
    const kernel = craft([{ name: 'files/0123456789abcdef', text: 'x'.repeat(50) }]).subarray(0, 90);
    const entries: Crafted[] = [{ name: 'parcel.json', text: '{}' }, { name: 'files/0123456789abcdee', text: kernel, method: 0 }, { name: 'files/0123456789abcdef', text: 'x'.repeat(50) }];
    const offset = craft(entries.slice(0, 1)).indexOf('PK\x01\x02') + 30 + 'files/0123456789abcdee'.length;
    await expect(read(craft(entries.map((one, index) => (index === 2 ? { ...one, offset } : one))))).rejects.toThrow('use the same bytes');
  });
  it('a bomb: before one byte of it is written if it says how large it gets, and at that size if it lies', async () => {
    const zeros = Buffer.alloc(30_000_000);
    const bomb = craft([{ name: 'parcel.json', text: '{}' }, { name: 'files/0123456789abcdef', text: zeros }]);
    expect(bomb.length).toBeLessThan(40_000);
    let written = 0;
    await expect(read(bomb, (bytes) => { written += bytes; })).rejects.toThrow('far larger');
    expect(written).toBe(0);
    await expect(read(craft([{ name: 'parcel.json', text: '{}' }, { name: 'files/0123456789abcdef', text: zeros, size: 100_000 }]), (bytes) => { written += bytes; })).rejects.toThrow('damaged');
    expect(written).toBeLessThanOrEqual(100_002);
  });
  it('one that is cut off anywhere', async () => {
    const whole = craft(good);
    await everyByte(whole, (length) => expect(read(whole.subarray(0, length)), `after ${length} bytes`).rejects.toThrow(/ZIP file/));
  });
  it('one with any single byte changed: it is refused, or what comes out is still the same', async () => {
    const whole = craft(good);
    await everyByte(whole, async (at) => {
      const other = Buffer.from(whole);
      other[at] = other[at]! ^ 0xff;
      const found = await read(other).catch((error: Error) => { expect(error.message, `byte ${at}`).toMatch(/ZIP file/); return null; });
      // A name that is not one of ours any more is left alone.
      for (const [name, text] of Object.entries(found ?? {})) expect(text, `byte ${at}`).toBe(inside[name as keyof typeof inside]);
    });
  });
});
