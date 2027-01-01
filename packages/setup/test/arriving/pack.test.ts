import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { packed, unpack } from '../../src/arriving/pack.ts';
import { isSameProgram } from '../../src/programFiles.ts';
import { folder } from '../world.ts';

const made = (list: unknown, content = '', length?: number): Buffer => {
  const names = Buffer.from(typeof list === 'string' ? list : JSON.stringify(list));
  const head = Buffer.alloc(4);
  head.writeUInt32BE(length ?? names.length);
  return gzipSync(Buffer.concat([head, names, Buffer.from(content)]));
};
const file = (path: string, size = 1) => ({ path, size, runs: false });

describe('a pack', () => {
  it('brings a folder back as it was', () => {
    const [from, to] = [folder(), join(folder(), 'new')];
    mkdirSync(join(from, 'app', 'assets'), { recursive: true });
    writeFileSync(join(from, 'node'), 'runs');
    writeFileSync(join(from, 'empty.txt'), '');
    writeFileSync(join(from, 'app', 'assets', 'a-1_b.js'), Buffer.from([0, 255, 10, 13]));
    writeFileSync(join(from, 'app', '.hidden'), 'ä');
    if (process.platform !== 'win32') expect(isSameProgram(from, from)).toBe(true);
    unpack(packed(from), to);
    expect(readdirSync(to, { recursive: true }).sort()).toEqual(readdirSync(from, { recursive: true }).sort());
    expect(readFileSync(join(to, 'app', 'assets', 'a-1_b.js'))).toEqual(Buffer.from([0, 255, 10, 13]));
    if (process.platform !== 'win32') expect([statSync(join(to, 'node')).mode & 0o111, statSync(join(to, 'empty.txt')).mode & 0o111]).toEqual([0o111, 0]);
  });
  it.each([
    '../evil', 'a/../../evil', '/evil', 'C:/evil', 'C:evil', '\\\\host\\share', 'a\\b', 'a//b', '', '.', '..', 'a/./b', 'con', 'NUL.txt', 'a/Com1', 'name.', 'name ', 'a:stream', 'a\u0000b', 'a\nb', 'ä', `${'a'.repeat(121)}`, 'a/'.repeat(300),
  ])('never writes to %j', (path) => {
    const inside = folder();
    expect(() => { unpack(made([file('good.txt'), file(path)], 'xy'), join(inside, 'new')); }).toThrow('not possible');
    expect(readdirSync(inside)).toEqual([]);
  });
  it.each<[string, Buffer]>([
    ['cut off', packedOf().subarray(0, 40)], ['no pack at all', Buffer.from('hello')], ['empty', gzipSync(Buffer.alloc(0))], ['a list that is longer than everything', made([], '', 1_000_000)], ['no list', made('{}')], ['not even JSON', made('{')],
    ['less content than it says', made([file('a', 5)], 'xy')], ['more content than it says', made([file('a', 1)], 'xy')], ['a size below zero', made([file('a', 3), file('b', -1)], 'xy')], ['the same name twice', made([file('a'), file('A')], 'xy')],
    ['a name that is a folder as well', made([file('a'), file('a/b')], 'xy')],
  ])('leaves nothing behind if it is %s', (_, pack) => {
    const to = join(folder(), 'new');
    expect(() => { unpack(pack, to); }).toThrow();
    expect(existsSync(to)).toBe(false);
  });
});
function packedOf(): Buffer { return made([file('a', 50)], 'x'.repeat(50)); }
