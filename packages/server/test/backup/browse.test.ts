import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listFolders, newFolder } from '../../src/backup/browse.ts';

const isWindows = process.platform === 'win32';
const folders: string[] = [];
const folder = (): string => { const made = mkdtempSync(join(tmpdir(), 'toastable-app-')); folders.push(made); return made; };
afterEach(() => { for (const one of folders.splice(0)) rmSync(one, { recursive: true, force: true }); });

describe('choosing a folder for backups', () => {
  it('begins with the disks and the folder of the account, and says where the tables are', async () => {
    const { path, above, folders: places } = await listFolders(null, folder());
    expect([path, above]).toEqual([null, null]);
    expect(places.filter(({ kind }) => kind === 'home')).toEqual([expect.objectContaining({ path: homedir() })]);
    const disks = places.filter(({ kind }) => kind === 'disk');
    expect(disks.length).toBeGreaterThan(0);
    for (const disk of disks) expect(disk).toEqual({ name: expect.any(String), path: isWindows ? expect.stringMatching(/^[A-Z]:\\$/) : expect.stringMatching(/^\//), kind: 'disk', freeBytes: expect.any(Number), hasData: expect.any(Boolean) });
    expect(places.some(({ hasData }) => hasData)).toBe(true);
  });
  it('lists names of folders in the order of people, and never a file, a link or what is hidden', async () => {
    const here = folder();
    for (const name of ['b 10', 'B 9', 'a', '.hidden', '$RECYCLE.BIN']) mkdirSync(join(here, name));
    writeFileSync(join(here, 'secret plan.txt'), '');
    symlinkSync(homedir(), join(here, 'link'), 'junction');
    const list = await listFolders(here, here);
    expect([list.path, list.above, list.hasMore]).toEqual([here, dirname(here), false]);
    expect(list.folders.map(({ name, path }) => [name, path])).toEqual(['a', 'B 9', 'b 10'].map((name) => [name, join(here, name)]));
  });
  it.each(['\\\\host\\share', '//host/share', '\\\\?\\C:\\', '\\\\.\\pipe', 'relative', '..', '', 'C:', 'file:///C:/', ...(isWindows ? ['\\Windows', '/Windows'] : ['C:\\'])])('never looks at %j', async (path) => {
    await expect(listFolders(path, folder())).rejects.toMatchObject({ code: 'invalidValue' });
    await expect(newFolder(path, 'x')).rejects.toMatchObject({ code: 'invalidValue' });
  });
  it('says the same of a file and of nothing', async () => {
    const here = folder();
    writeFileSync(join(here, 'file'), '');
    const said = async (path: string): Promise<unknown> => listFolders(path, here).then(() => null, (error: unknown) => String(error));
    expect(await said(join(here, 'file'))).toBe(await said(join(here, 'nothing')));
    expect(await said(here)).toBeNull();
  });
  it('makes a folder with a name that every system takes, and no other', async () => {
    const here = folder();
    const made = await newFolder(here, 'Sicherung für Ada');
    expect(existsSync(made.path)).toBe(false);
    made.make();
    expect((await listFolders(here, here)).folders.map(({ name }) => name)).toEqual(['Sicherung für Ada']);
    expect(() => { made.make(); }).toThrow('there already');
    for (const name of ['..', '.', 'a/b', 'a\\b', '../x', 'x:y', 'con', 'NUL.txt', 'end.', 'a*', 'a?']) await expect(newFolder(here, name), name).rejects.toMatchObject({ code: 'invalidValue', path: ['name'] });
  });
});
