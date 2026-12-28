import fs, { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { cleanFilename, detectType } from '../../src/data/files/detect.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { csvLine } from '../../src/data/files/csv.ts';

const root = mkdtempSync(join(tmpdir(), 'sharetable-files-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const bytes = (value: string): Uint8Array => Uint8Array.from(value, (char) => char.charCodeAt(0));
const files = (): string[] => readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name);

describe('the type of a file', () => {
  it.each([
    ['\x89PNG\r\n\x1a\n....', 'evil.html', 'image/png'], ['<html><script>', 'photo.png', 'text/html'], ['  <!DOCTYPE HTML>', 'x', 'text/html'], ['<?xml version="1.0"?><svg xmlns="x">', 'a.png', 'image/svg+xml'],
    ['hello', 'a.html', 'text/html'], ['RIFF1234WEBPVP8', 'a', 'image/webp'], ['\0\0\0\x20ftypavif', 'a', 'image/avif'], ['PK\x03\x04abc', 'a.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
    ['PK\x03\x04abc', 'a.pdf', 'application/zip'], ['a,b', 'a.csv', 'text/csv'], ['a\0b', 'a.csv', 'application/octet-stream'], ['', 'a.png', 'application/octet-stream'], ['MZ\0\0', 'a.png', 'application/octet-stream'],
  ])('%j named %s is %s', (content, name, type) => expect(detectType(bytes(content), name)).toBe(type));
  it.each([['../../a.txt', 'a.txt'], ['C:\\x\\b.txt', 'b.txt'], ['a\r\nb.txt', 'ab.txt'], ['..', 'file'], ['', 'file'], ['x\u202efdp.exe', 'xfdp.exe'], [`${'a'.repeat(300)}.pdf`, `${'a'.repeat(180)}.pdf`]])('cleans the name %j', (name, clean) => expect(cleanFilename(name)).toBe(clean));
});

describe('the file folder', () => {
  const folder = new FileFolder(root);
  it('saves under a random name and reads it back', async () => {
    const saved = await folder.save((async function* parts() { yield Buffer.from('hello '); yield Buffer.from('world'); })(), '../a.txt', 100);
    expect(saved).toMatchObject({ filename: 'a.txt', mediaType: 'text/plain', size: 11, sha256: 'b94d27b9934d3e08a52e52d7da7dabfac484efe37a5380ee9088f7ace2efcde9' });
    expect(saved.storageName).toMatch(/^[a-f0-9]{64}$/);
    expect(await folder.read(saved.storageName).toArray().then((parts) => Buffer.concat(parts).toString())).toBe('hello world');
    await folder.remove(saved.storageName);
    expect(files()).toEqual([]);
  });
  it('leaves nothing behind when a file is too large or breaks off', async () => {
    await expect(folder.save([Buffer.alloc(60), Buffer.alloc(60)] as unknown as AsyncIterable<Uint8Array>, 'a', 100)).rejects.toMatchObject({ code: 'tooLarge' });
    await expect(folder.save((async function* parts() { yield Buffer.alloc(200_000); throw new Error('gone'); })(), 'a', 1e6)).rejects.toThrow('gone');
    expect(files()).toEqual([]);
  });
  it('has the content on the disk before it gets its name, and says when that fails', async () => {
    const seen: string[][] = [];
    const flush = vi.spyOn(fs, 'fsync').mockImplementation(((file: number, done: (error: Error | null) => void) => { seen.push([...files(), String(fs.fstatSync(file).size)]); setTimeout(done, 50, null); }) as typeof fs.fsync);
    const save = () => folder.save(Readable.from([Buffer.from('hello')]), 'a', 100);
    const { storageName } = await save();
    expect(seen).toEqual([[`${storageName}.part`, '5']]);
    await folder.remove(storageName);
    flush.mockImplementation(((_file: number, done: (error: Error | null) => void) => { done(new Error('disk')); }) as typeof fs.fsync);
    await expect(save()).rejects.toThrow('disk');
    expect(files()).toEqual([]);
    // The real one, on this system.
    flush.mockRestore();
    await folder.remove((await save()).storageName);
  });
  it('takes no path as a name', () => { for (const name of ['../x', 'a/b', '', 'A'.repeat(64)]) expect(() => folder.read(name)).toThrow('Not a storage name'); });
});

it('CSV quotes what needs it and marks what a spreadsheet would run', () => {
  expect(csvLine(['a', 'b,c', 'd "e"', 'f\ng', ''], true)).toBe('a,"b,c","d ""e""","f\ng",\r\n');
  expect(csvLine(['=1+1', '@x', '-5', '+1.5%', '-cmd', ' =1'], true)).toBe("'=1+1,'@x,-5,+1.5%,'-cmd,' =1\r\n");
  expect(csvLine(['＝1+1', '＠x', '\t=1', '\n=1', '1-1'], true)).toBe("'＝1+1,'＠x,'\t'=1,\"'\n'=1\",1-1\r\n");
  expect(csvLine(['=1+1'], false)).toBe('=1+1\r\n');
  expect(csvLine(['a;=1', 'a; -5;b', 'a;-b', "- milk\n- eggs", '- a\n- f(1)', 'x\n@y'], true)).toBe(`"a;'=1","a; -5;b","a;'-b","'- milk\n- eggs","'- a\n'- f(1)","x\n'@y"\r\n`);
  expect(csvLine(['a', 'b;c', '-1.234,50 €', '- €5', '-12 €+1', '-€1,234.50', '-1 234,5 %'], true, ';')).toBe('a;"b;c";"-1.234,50 €";\'- €5;\'-12 €+1;"-€1,234.50";"-1 234,5 %"\r\n');
  const start = performance.now();
  for (const text of ['\t', ';', ' ', '\n', '\t- ', '1']) csvLine([`-1${text.repeat(100_000)}x`, `;-${text.repeat(100_000)}x`], true);
  expect(performance.now() - start).toBeLessThan(1000);
});
