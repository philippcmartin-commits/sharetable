import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { noteMadeHere, wasMadeHere } from '../../../../tools/build/madeHere.ts';
import { differences, nodeFrom } from '../../../../tools/build/packs.ts';
import { sha256Of } from '../../../server/src/updates/signed.ts';
import { packed } from '../../src/arriving/pack.ts';
import { folder } from '../world.ts';

test('takes Node only out of an archive that its makers have published, for this system and version', () => {
  const at = folder();
  mkdirSync(join(at, 'node-v26.7.0-linux-x64/bin'), { recursive: true });
  writeFileSync(join(at, 'node-v26.7.0-linux-x64/bin/node'), 'the program');
  const archive = spawnSync('tar', ['-czf', '-', 'node-v26.7.0-linux-x64'], { cwd: at, windowsHide: true }).stdout;
  const name = 'node-v26.7.0-linux-x64.tar.gz';
  const sums = `${'0'.repeat(64)}  node-v26.7.0.pkg\n${sha256Of(archive)}  ${name}\n`;
  expect(String(nodeFrom(archive, name, sums, 'linux-x64'))).toBe('the program');
  expect(() => nodeFrom(Buffer.concat([archive, Buffer.from('x')]), name, sums, 'linux-x64')).toThrow('isn\'t the one');
  expect(() => nodeFrom(archive, name.replace('v26', 'v24'), sums, 'linux-x64')).toThrow('has to be');
  expect(() => nodeFrom(archive, name, sums, 'linux-arm64')).toThrow('has to be');
});
test('knows which packs were made here, by their content', () => {
  const list = join(folder(), 'dist', 'made-here.txt');
  expect(wasMadeHere(Buffer.from('mine'), list)).toBe(false);
  noteMadeHere(Buffer.from('mine'), list);
  expect([wasMadeHere(Buffer.from('mine'), list), wasMadeHere(Buffer.from('of GitHub'), list)]).toEqual([true, false]);
});
test('says which files differ between two packs', () => {
  const pack = (files: Record<string, string>): Buffer => { const at = folder(); for (const [name, text] of Object.entries(files)) writeFileSync(join(at, name), text); return packed(at, 1); };
  expect(differences(pack({ a: '1', b: '2' }), pack({ a: '1', b: '2' }))).toEqual([]);
  expect(differences(pack({ a: '1', b: '2', c: '3' }), pack({ a: '1', b: 'x', d: '4' }))).toEqual(['b', 'c', 'd']);
});
