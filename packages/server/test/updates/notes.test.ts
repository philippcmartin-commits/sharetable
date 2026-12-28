import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { notesFor, sumsOf } from '../../../../tools/build/notes.ts';
import { newerThan, releasesIn } from '../../src/updates/releases.ts';
import { dataFolder } from '../app/client.ts';

const FILE = '# Top\n\n## Not released yet\n\n### New\n\n- Later\n\n## 0.2.0 (2027-01-15)\n\n### New\n\n- One (step 11)\n- Two\n\n### Security\n\n- Three\n\n## 0.1.0 (2026-12-26)\n\n### New\n\n- First\n';

it('the text for a release is what the file says about this version, and nothing else', () => {
  const notes = notesFor(FILE, '0.2.0');
  expect(notes).toMatch(/^### New\n\n- One \(step 11\)\n- Two\n\n### Security\n\n- Three\n\nThis version changes the database/);
  expect(notesFor(FILE, '0.1.0')).toBe('### New\n\n- First\n');
  expect(() => notesFor(FILE, '0.3.0')).toThrow(/no version 0.3.0. It has 0.2.0, 0.1.0/);
  expect(() => notesFor(FILE.replace('### Security', '### Safety'), '0.2.0')).toThrow(/Safety/);
});
it('the mark for security repairs arrives in the app of somebody with an older version', () => {
  const read = (version: string) => newerThan('0.0.1', releasesIn([{ tag_name: `v${version}`, body: notesFor(FILE, version) }]) ?? [], { owner: 'a', name: 'b' })[0]?.isSecurity;
  expect([read('0.2.0'), read('0.1.0')]).toEqual([true, false]);
});
it('sums are those that other programs work out', async () => {
  const folder = dataFolder();
  writeFileSync(join(folder, 'one.zip'), 'abc');
  writeFileSync(join(folder, 'two.zip'), '');
  expect(await sumsOf([join(folder, 'one.zip'), join(folder, 'two.zip')])).toBe(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  one.zip\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  two.zip\n');
  await expect(sumsOf([join(folder, 'one.zip'), join(folder, 'one.zip')])).rejects.toThrow(/Two files/);
  await expect(sumsOf([join(folder, 'three.zip')])).rejects.toThrow(/ENOENT/);
});
