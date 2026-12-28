import { existsSync, mkdirSync, readdirSync, renameSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { expect, test } from 'vitest';
import { install, startAndWait, stop } from '../src/install.ts';
import { finishSwap, restoreBackup } from '../src/restore.ts';
import { madeUpSystem, makeTables, newPlace, release, textOf } from './world.ts';

async function installed() {
  const { place, data, settings } = newPlace();
  const system = madeUpSystem(place);
  const said: string[] = [];
  const job = { place, system, say: (line: string) => { said.push(line); }, warn: () => {} };
  await install({ ...job, release: release('1.0.0', 'good') }, { ...settings, port: 4396 }, { autostart: false });
  const database = (folder = data) => textOf(folder);
  return { place, data, system, said, job, database, beside: () => readdirSync(dirname(data)).sort() };
}
const bring = (folder: string): boolean => { makeTables(folder, 'from the backup;'); return true; };

test('a backup takes the place of the data, which stays beside it, and everybody could work until then', async () => {
  const { place, data, job, database } = await installed();
  let wasRunning = false;
  const done = await restoreBackup(job, (folder) => { wasRunning = place.isRunning; return bring(folder); }, new Date('2026-12-20T10:11:12Z'));
  expect(wasRunning).toBe(true);
  expect(done).toMatchObject({ before: `${data}-before-2026-12-20-10-11-12`, state: { phase: 'running', version: '1.0.0' } });
  expect([database(), database(done?.before)]).toEqual(['from the backup;1.0.0;', '1.0.0;']);
  expect([place.swap, place.settings.data]).toEqual([null, data]);
});

test('a backup that can not be restored changes nothing, and what was begun is taken away', async () => {
  const { place, job, database, beside } = await installed();
  expect(await restoreBackup(job, (folder) => { bring(folder); return false; })).toBeNull();
  await expect(restoreBackup(job, (folder) => { bring(folder); throw new Error('the stick is gone'); })).rejects.toThrow('the stick is gone');
  expect([place.isRunning, place.state?.phase, database(), beside()]).toEqual([true, 'running', '1.0.0;', ['data']]);
  place.trial = { from: '0.9.0', to: '1.0.0', copy: 'x', step: 'trying' };
  await expect(restoreBackup(job, bring)).rejects.toThrow('isn\'t decided yet');
  place.trial = null;
});

test('one that was not running is started, and a power cut between the two moves is finished by the next start', async () => {
  const { place, data, system, job, database, beside } = await installed();
  await stop(place);
  const swap = { restored: `${data}-restored-x`, before: `${data}-before-x` };
  const done = await restoreBackup(job, bring);
  expect(done?.state.phase).toBe('running');
  await stop(place);
  // The first move was done, the second was not.
  mkdirSync(swap.restored);
  makeTables(swap.restored, 'second backup;');
  renameSync(data, swap.before);
  place.swap = swap;
  await startAndWait({ place, system });
  expect([database(), existsSync(swap.restored), existsSync(swap.before), place.swap]).toEqual(['second backup;1.0.0;', false, true, null]);
  // Everything was moved, only the note was still there.
  await stop(place);
  place.swap = swap;
  finishSwap(place);
  expect([database(), place.swap, beside().includes(basename(swap.before))]).toEqual(['second backup;1.0.0;', null, true]);
  // The restored one was taken away by somebody after the first move: the data from before comes back.
  await stop(place);
  const third = { restored: `${data}-restored-y`, before: `${data}-before-y` };
  renameSync(data, third.before);
  place.swap = third;
  await startAndWait({ place, system });
  expect([database(), existsSync(third.before), place.swap]).toEqual(['second backup;1.0.0;1.0.0;', false, null]);
});
