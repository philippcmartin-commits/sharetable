import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { install, remove, startAndWait, stop, update } from '../src/install.ts';
import type { Job } from '../src/install.ts';
import type { Place } from '../src/place.ts';
import { keepRunning, madeUpSystem, newPlace, release, textOf } from './world.ts';
import type { Behaviour } from './world.ts';

const PORT = 4397;
async function installed(behaviour: Behaviour = 'good', wellMs?: number) {
  const { place, data, settings } = newPlace();
  const system = madeUpSystem(place, wellMs ? { wellMs } : {});
  const said: string[] = [];
  const job = (from: string): Job => ({ place, system, release: from, say: (line) => { said.push(line); }, warn: (_, line) => { said.push(line); } });
  const state = await install(job(release('1.0.0', behaviour)), { ...settings, port: PORT }, { autostart: true });
  return { place, data, system, said, job, state, database: () => textOf(data) };
}
const versions = (place: Place): string[] => readdirSync(place.versions).sort();

test('installs, starts, stops, starts again, and removes everything but the data', async () => {
  const { place, system, state, database } = await installed();
  expect(state).toMatchObject({ phase: 'running', version: '1.0.0', url: 'http://localhost:1' });
  expect(system.registered).toEqual(['Test']);
  await stop(place);
  expect([place.isRunning, place.state?.phase, place.isAskedToStop]).toEqual([false, 'stopped', false]);
  await startAndWait({ place, system });
  expect(database()).toBe('1.0.0;1.0.0;');
  await remove(place, system);
  expect(system.registered).toEqual([]);
  // The rest is deleted by the command, because it is still running from there.
  expect(readdirSync(place.folder).filter((name) => !name.startsWith('ShareTable') && name !== 'sharetable').sort()).toEqual(['current', 'versions', 'work']);
  // Cut off before that, it can be done again.
  await remove(place, system);
  expect(database()).toBe('1.0.0;1.0.0;');
});

test('an update keeps the version before and drops older ones', async () => {
  const { place, job, database } = await installed();
  expect(await update(job(release('1.1.0', 'good')))).toMatchObject({ phase: 'running', version: '1.1.0' });
  await update(job(release('1.2.0', 'good')));
  expect([place.current, versions(place), place.outcome?.ok, place.trial]).toEqual(['1.2.0', ['1.1.0', '1.2.0'], true, null]);
  expect(database()).toBe('1.0.0;1.1.0;1.2.0;');
  await expect(update(job(release('1.2.0', 'good')))).rejects.toThrow('installed already');
});

test.each([['broken', 'the change 2.0.0 failed'], ['shaky', 'fell over']] as const)('an update that is %s goes back, and the data is as before', async (behaviour, reason) => {
  // Long enough to see it fall over on a busy computer.
  const { place, job, database } = await installed('good', 2000);
  await expect(update(job(release('2.0.0', behaviour)))).rejects.toThrow(`1.0.0 runs again and the data is as before. The reason was: ${reason}`);
  expect([place.current, place.state?.version, place.state?.phase, versions(place)]).toEqual(['1.0.0', '1.0.0', 'running', ['1.0.0']]);
  expect(database()).toBe('1.0.0;1.0.0;');
});

test('an update that fails once and then works stays', async () => {
  const { place, job } = await installed();
  await update(job(release('2.0.0', 'second')));
  expect([place.current, place.outcome?.ok]).toEqual(['2.0.0', true]);
});

test('an update whose program never shows itself goes back', async () => {
  const { place, data, job } = await installed();
  const next = job(release('2.0.0', 'good'));
  const real = next.system.start;
  let starts = 0;
  // The new one doesn't come up at all, only the old one afterwards.
  const system = { ...next.system, start: (...given: Parameters<typeof real>) => { if (++starts > 1) real(...given); } };
  await expect(update({ ...next, system, signOfLifeMs: 600 })).rejects.toThrow('no sign of life');
  expect([place.current, place.state?.phase, textOf(data)]).toEqual(['1.0.0', 'running', '1.0.0;1.0.0;']);
});

test('a version that does not run on this computer changes nothing', async () => {
  const { place, job, database } = await installed();
  const wrong = release('2.0.0', 'good');
  writeFileSync(join(wrong, 'server.js'), 'process.exit(5)');
  await expect(update(job(wrong))).rejects.toThrow('Nothing was changed');
  expect([place.current, place.state?.phase, versions(place), database()]).toEqual(['1.0.0', 'running', ['1.0.0'], '1.0.0;']);
});

test('bad folders, names, versions and a used port are refused before anything is made', async () => {
  const { place, data, settings } = newPlace();
  const from = release('1.0.0', 'good');
  const attempt = (more: Partial<Place['settings']>, program = from) => install({ place, system: madeUpSystem(place), release: program, say: () => {}, warn: () => {} }, { ...settings, port: PORT, ...more }, { autostart: false });
  await expect(attempt({ data: join(place.folder, 'data') })).rejects.toThrow('two folders');
  await expect(attempt({ data: join(place.folder, '..') })).rejects.toThrow('two folders');
  await expect(attempt({ data: 'data' })).rejects.toThrow('whole path');
  await expect(attempt({ data: '\\\\server\\share\\data' })).rejects.toThrow(/network drive|whole path/);
  await expect(attempt({ data: join(data, 'Dropbox', 'x') })).rejects.toThrow('cloud');
  for (const name of ['a b', '-x', '..\\x', 'a&b', '']) await expect(attempt({ name })).rejects.toThrow('letters');
  const odd = release('1.0.0', 'good');
  for (const version of ['../../x', '1.0', '1.0.0/..', '1.0.0-..', '1.0.0 & x']) {
    writeFileSync(join(odd, 'package.json'), JSON.stringify({ version }));
    await expect(attempt({}, odd)).rejects.toThrow('is not a version');
  }
  const other = createServer();
  await new Promise<void>((done) => { other.listen(0, '127.0.0.1', done); });
  await expect(attempt({ port: (other.address() as AddressInfo).port })).rejects.toThrow('used by another program');
  other.close();
  expect(existsSync(place.folder)).toBe(false);
  mkdirSync(place.folder);
  writeFileSync(join(place.folder, 'letter.txt'), 'mine');
  await expect(attempt({})).rejects.toThrow('isn\'t empty');
  expect(readdirSync(place.folder)).toEqual(['letter.txt']);
});

test('two commands never change something at once, and an update that is not decided comes first', async () => {
  const { place, system, job } = await installed();
  const updates = await Promise.allSettled([update(job(release('1.1.0', 'good'))), update(job(release('1.2.0', 'good'))), remove(place, system)]);
  expect(updates.map(({ status }) => status)).toEqual(['fulfilled', 'rejected', 'rejected']);
  expect(String((updates[1] as PromiseRejectedResult).reason)).toContain('still working');
  expect([place.current, place.state?.phase, versions(place)]).toEqual(['1.1.0', 'running', ['1.0.0', '1.1.0']]);
  const trial = { from: '1.0.0', to: '1.1.0', copy: 'the good one', step: 'trying' } as const;
  place.trial = trial;
  await expect(update(job(release('1.3.0', 'good')))).rejects.toMatchObject({ why: 'notDecided' });
  expect([place.trial, versions(place)]).toEqual([trial, ['1.0.0', '1.1.0']]);
  place.trial = null;
});

test('a server that does not start says why', async () => {
  await expect(installed('broken')).rejects.toThrow('the change 1.0.0 failed');
});
test('keeps in mind how others get in, as the server says it, for as long as it runs', async () => {
  const { place, state } = await installed('open');
  expect(state.door).toEqual({ port: 4344, link: 'first' });
  while (place.state?.door?.port !== 4345) await new Promise((done) => { setTimeout(done, 50); });
  // It is still the same start.
  expect(place.state).toEqual({ ...state, door: { port: 4345, link: 'second' } });
  await stop(place);
  expect(place.state?.door).toBeUndefined();
});
test('keeps which copies there are, also when it is stopped, and writes only when something is different', async () => {
  const { place } = await installed('copies');
  const named = async (name: string): Promise<void> => { while (place.copies?.bases[0]?.name !== name) await new Promise((done) => { setTimeout(done, 20); }); };
  await named('Second');
  await stop(place);
  expect(place.copies?.bases[0]?.name).toBe('Second');
  // The next start says the same as the last word before. The file of then stays, as its time shows.
  place.copies = { folders: [], bases: [{ id: 'app1', name: 'First', snapshots: [] }] };
  const file = join(place.folder, 'copies.json');
  const then = new Date('2026-01-01T00:00:00Z');
  utimesSync(file, then, then);
  const over = keepRunning(place);
  while (place.state?.phase !== 'running') await new Promise((done) => { setTimeout(done, 20); });
  await new Promise((done) => { setTimeout(done, 700); });
  expect(statSync(file).mtimeMs).toBe(then.getTime());
  await named('Second');
  place.askToStop();
  await over;
});
test('a list of copies that can not be written ends nothing, and is written as soon as that works', async () => {
  const { place, system } = await installed('copies');
  await stop(place);
  // A folder in its place: every attempt to write the file fails.
  const file = join(place.folder, 'copies.json');
  rmSync(file, { force: true });
  mkdirSync(join(file, 'inside'), { recursive: true });
  await startAndWait({ place, system });
  // After the last word about it, so only another try can write it.
  await new Promise((done) => { setTimeout(done, 2200); });
  expect([place.state?.phase, place.isRunning, place.copies]).toEqual(['running', true, null]);
  rmSync(file, { recursive: true });
  while (place.copies === null) await new Promise((done) => { setTimeout(done, 20); });
  await stop(place);
});
test('writes down when ShareTable was there in a browser, but not each of many times', async () => {
  const { place, state } = await installed('visited');
  expect(state.arrivedAt).toBeNull();
  const seen = new Set<unknown>();
  while (place.state?.arrivedAt !== '2026-12-28T10:00:59.000Z') { seen.add(place.state?.arrivedAt); await new Promise((done) => { setTimeout(done, 5); }); }
  expect(seen.size).toBeLessThan(4);
  expect({ ...place.state, arrivedAt: null }).toEqual({ ...state, door: null });
  await stop(place);
});
