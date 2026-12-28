import { randomBytes } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SealedReader, SealedWriter } from '../../src/data/moving/snapshots/sealed.ts';
import { parcelFolder } from './parcels.ts';

const key = randomBytes(32);
const [ID, OTHER] = ['snpAAAAAAAAAAAAAA', 'snpBBBBBBBBBBBBBB'];
// Random, so that packing makes it no smaller and it takes several pieces.
const long = randomBytes(200_000).toString('base64');
async function* some(...parts: string[]): AsyncGenerator<string> { for (const part of parts) yield await Promise.resolve(part); }
async function sealed(id = ID): Promise<string> {
  const path = join(parcelFolder(), 'one');
  const writer = await SealedWriter.create(path, key, id);
  await writer.part('long', some(long.slice(0, 100_000), long.slice(100_000)));
  await writer.part('nothing', some());
  await writer.part('short', some('Topsecret ä'));
  await writer.finish();
  return path;
}
const read = async (path: string, name: string, id = ID, with_ = key): Promise<string> => {
  const reader = await SealedReader.open(path, with_, id);
  try { return await reader.text(name, 1_000_000); } finally { await reader.close(); }
};
/** Where each piece begins and ends. */
function pieces(content: Buffer): [number, number][] {
  const found: [number, number][] = [];
  for (let at = 40; at < content.length - 16;) { const end = at + 4 + content.readUInt32BE(at) + 16; found.push([at, end]); at = end; }
  return found;
}

describe('a sealed file', () => {
  it('gives back each part, in any order', async () => {
    const path = await sealed();
    expect(await read(path, 'short')).toBe('Topsecret ä');
    expect(await read(path, 'nothing')).toBe('');
    expect(await read(path, 'long') === long).toBe(true);
    expect(readFileSync(path).includes('Topsecret')).toBe(false);
    await expect(read(path, 'other')).rejects.toThrow('not complete');
  });
  it('opens only with its key and as the snapshot it is', async () => {
    const path = await sealed();
    await expect(read(path, 'short', ID, randomBytes(32))).rejects.toThrow('damaged');
    await expect(read(path, 'short', OTHER)).rejects.toThrow('damaged');
  });
  it('notices every kind of change', async () => {
    const path = await sealed();
    const good = readFileSync(path);
    const places = pieces(good);
    expect(places.length).toBeGreaterThan(5);
    const whole = async (content: Buffer): Promise<void> => {
      const changed = join(parcelFolder(), 'changed');
      writeFileSync(changed, content);
      for (const part of ['long', 'nothing', 'short']) await read(changed, part);
    };
    await whole(good);
    const [first, second] = places as [[number, number], [number, number]];
    expect(first[1] - first[0]).toBe(second[1] - second[0]);
    const swapped = Buffer.concat([good.subarray(0, first[0]), good.subarray(...second), good.subarray(...first), good.subarray(second[1])]);
    await expect(whole(swapped)).rejects.toThrow('damaged');
    await expect(whole(Buffer.concat([good.subarray(0, first[0]), good.subarray(first[1])]))).rejects.toThrow('damaged');
    for (const at of [10, first[0] + 100, places.at(-1)![0] + 6, good.length - 5]) {
      const bent = Buffer.from(good);
      bent[at]! ^= 1;
      await expect(whole(bent), `byte ${at}`).rejects.toThrow('damaged');
    }
    const cut = join(parcelFolder(), 'cut');
    copyFileSync(path, cut);
    truncateSync(cut, good.length - 1);
    await expect(read(cut, 'short')).rejects.toThrow('damaged');
  });
  it('has its name only when it is complete, and leaves nothing when it is given up', async () => {
    const folder = parcelFolder();
    const writer = await SealedWriter.create(join(folder, 'one'), key, ID);
    await writer.part('a', some('b'));
    expect(readdirSync(folder)).toEqual(['one.part']);
    await writer.discard();
    expect(readdirSync(folder)).toEqual([]);
  });
  it('says that it is gone', async () => { await expect(read(join(parcelFolder(), 'none'), 'a')).rejects.toThrow('gone'); });
});
