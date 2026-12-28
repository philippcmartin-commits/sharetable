import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { parse, join } from 'node:path';
import { expect, it } from 'vitest';
import { needGoodFolders } from '../src/folders.ts';
import { install, installedElsewhere, placeToUse, stop } from '../src/install.ts';
import { Place } from '../src/place.ts';
import type { System } from '../src/systems/system.ts';
import { folder, madeUpSystem, makeTables, newPlace, release, textOf } from './world.ts';

const isWindows = process.platform === 'win32';
const name = 'Test';
const why = (reason: string) => expect.objectContaining({ why: reason }) as Error;

it('sees that a folder leads to another computer or into a cloud, also if it does not exist yet', () => {
  const { place, data } = newPlace();
  const asked: string[] = [];
  const onServer = (path: string): string => { asked.push(path); return '\\\\server\\share'; };
  expect(() => { needGoodFolders(place, { data: join(data, 'new', 'tables'), name }, onServer); }).toThrow(why('dataOnNetwork'));
  // The nearest one that is there: only that one can say where it leads.
  expect(asked).toEqual([data]);
  expect(() => { needGoodFolders(place, { data, name }, () => join(place.folder, 'inside')); }).toThrow(why('dataInProgram'));
  const cloud = join(folder(), 'Dropbox');
  const link = join(folder(), 'letters');
  mkdirSync(cloud);
  symlinkSync(cloud, link, 'junction');
  expect(() => { needGoodFolders(place, { data: join(link, 'tables'), name }); }).toThrow(why('dataInCloud'));
  needGoodFolders(place, { data: join(data, 'new', 'tables'), name });
});
it.each(['My Drive', 'Meine Ablage', 'Mon Drive', 'Google Drive', 'Geteilte Ablagen'])('knows Google Drive in the language of the person: %s', (called) => {
  const { place, data } = newPlace();
  expect(() => { needGoodFolders(place, { data: join(data, called, 'tables'), name }); }).toThrow(why('dataInCloud'));
  needGoodFolders(place, { data: join(data, `${called} of Zoë`), name });
});
it('refuses a file, a disk that is not there, and a folder that this account may not read', () => {
  const { place, data } = newPlace();
  const file = join(data, 'letter.txt');
  writeFileSync(file, 'mine');
  for (const wrong of [file, join(file, 'tables')]) expect(() => { needGoodFolders(place, { data: wrong, name }); }).toThrow(why('dataIsFile'));
  const free = 'QXYZW'.split('').find((letter) => !existsSync(`${letter}:\\`));
  if (isWindows && free !== undefined) expect(() => { needGoodFolders(place, { data: `${free}:\\tables`, name }); }).toThrow(why('dataPath'));
  const closed = join(data, 'closed');
  mkdirSync(closed);
  const icacls = (...more: string[]) => spawnSync('icacls', [closed, ...more], { stdio: 'ignore' });
  if (isWindows) icacls('/deny', '*S-1-1-0:(RD)'); else chmodSync(closed, 0o000);
  try {
    if (process.getuid?.() !== 0) expect(() => { needGoodFolders(place, { data: closed, name }); }).toThrow(why('dataClosed'));
  } finally { if (isWindows) icacls('/remove:d', '*S-1-1-0'); else chmodSync(closed, 0o700); }
});

const job = (place: Place, system: System) => ({ place, system, release: release('1.0.0', 'good'), say: () => {}, warn: () => {} });
it('leaves a ShareTable in another folder its task, and leads there', async () => {
  const { place, settings } = newPlace();
  const first = madeUpSystem(place);
  await install(job(place, first), { ...settings, port: 4394 }, { autostart: true });
  // The same computer, and somebody opens the setup, which knows only the usual place.
  const usual = new Place(join(folder(), 'program'));
  const system: System = { ...madeUpSystem(usual), usual: { program: usual.folder, data: '' }, registeredAt: first.registeredAt, register: () => { throw new Error('Took it over'); } };
  expect(placeToUse(system, 'Test').folder).toBe(place.folder);
  await expect(install(job(usual, system), { ...settings, data: join(folder(), 'data'), port: 4395 }, { autostart: true })).rejects.toMatchObject({ why: 'elsewhere', message: expect.stringContaining(place.folder) as string });
  expect([existsSync(usual.folder), first.registered]).toEqual([false, ['Test']]);
  // Also a damaged one is still there, or a second one would be made beside its tables.
  for (const lost of [place.command, join(place.folder, 'current'), join(place.folder, 'settings.json')]) {
    const text = readFileSync(lost);
    rmSync(lost);
    expect([lost, placeToUse(system, 'Test').folder]).toEqual([lost, place.folder]);
    await expect(install(job(usual, system), { ...settings, data: join(folder(), 'data'), port: 4395 }, { autostart: true })).rejects.toMatchObject({ why: 'elsewhere' });
    writeFileSync(lost, text);
  }
  // Another name is another ShareTable, and a task whose program is gone is in nobody's way.
  expect(placeToUse(system, 'Other').folder).toBe(usual.folder);
  expect(installedElsewhere({ place: usual, system: { ...system, registeredAt: () => join(folder(), 'gone', 'ShareTable.cmd') } }, 'Test')).toBeNull();
  // Windows doesn't say every letter. Then nobody can look, so it counts.
  expect(installedElsewhere({ place: usual, system: { ...system, registeredAt: () => `${parse(usual.folder).root}Zo?\\ShareTable.cmd` } }, 'Test')).not.toBeNull();
  await stop(place);
});
it('copies tables that are there before it goes on with them, and never drops such a copy', async () => {
  const { data, settings } = newPlace();
  for (const found of ['tables from before', 'again', 'and again']) {
    makeTables(data, found);
    const place = new Place(join(folder(), 'program'));
    await install(job(place, madeUpSystem(place)), { ...settings, port: 4393 }, { autostart: false });
    await stop(place);
  }
  const copies = readdirSync(join(data, 'before-update'));
  expect(copies.map((one) => textOf(join(data, 'before-update', one))).sort()).toEqual(['tables from before', 'tables from before1.0.0;again', 'tables from before1.0.0;again1.0.0;and again']);
  expect(textOf(data)).toBe('tables from before1.0.0;again1.0.0;and again1.0.0;');
});
