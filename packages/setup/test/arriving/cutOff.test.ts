import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { bringDownloaded, downloadsOf } from '../../src/arriving/arrive.ts';
import { keepNext, startKeeper } from '../../src/arriving/keepNext.ts';
import { packed } from '../../src/arriving/pack.ts';
import { choose, install, startAndWait, tryOut } from '../../src/install.ts';
import { flushAll } from '../../src/programFiles.ts';
import { run } from '../../src/run.ts';
import { whileStopped } from '../../src/serverCommand.ts';
import { Trials } from '../../src/trial.ts';
import { atEnd, madeUpSystem, newPlace, release, textOf } from '../world.ts';
import type { Behaviour } from '../world.ts';
import { download, packOf, trust } from './signedRelease.ts';

const sleep = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });
const until = async (is: () => boolean, seconds = 30): Promise<void> => {
  for (const end = Date.now() + seconds * 1000; !is(); await sleep(20)) if (Date.now() > end) throw new Error('It never came to that');
};
/** 1.0.0 has run and has ended, with 1.1.0 beside it. */
async function two(behaviour: Behaviour = 'good') {
  const { place, data, settings } = newPlace();
  const end = new AbortController();
  const system = madeUpSystem(place);
  let over: Promise<unknown> = Promise.resolve();
  system.start = () => { over = run(place, { wellMs: 100, signal: end.signal, system }); };
  await install({ place, system, release: release('1.0.0', 'good'), say: () => {}, warn: () => {} }, settings, { autostart: false });
  end.abort();
  await over;
  cpSync(release('1.1.0', behaviour), place.version('1.1.0'), { recursive: true });
  return { place, data, system };
}
/** What the system does after a power cut: it starts the version in `current`. */
async function boot(place: Awaited<ReturnType<typeof two>>['place'], system: Awaited<ReturnType<typeof two>>['system'], more: Parameters<typeof run>[1] = {}) {
  const end = new AbortController();
  const over = run(place, { wellMs: 100, signal: end.signal, system, ...more });
  atEnd(() => { end.abort(); return over; });
  await until(() => place.trial === null && place.state?.phase === 'running');
}

test('a power cut while the new version is tried: the next start is that of the version before, with the tables from before', async () => {
  const { place, data, system } = await two('silent');
  tryOut(place, '1.0.0', '1.1.0');
  expect([place.current, place.now, place.direct[0], place.directOf(place.now ?? '')[0]]).toEqual(['1.0.0', '1.1.0', place.node('1.0.0'), place.node('1.1.0')]);
  // The new one has changed them already.
  writeFileSync(join(data, 'toastable.db'), 'changed by 1.1.0');
  await boot(place, system);
  expect([place.current, place.now, place.state?.version, place.outcome?.ok, place.outcome?.reason]).toEqual(['1.0.0', '1.0.0', '1.0.0', false, 'The update was cut off']);
  expect(textOf(data)).toBe('1.0.0;1.0.0;');
}, 60_000);

test('a power cut just after the new version has passed: it stays, and its tables too', async () => {
  const { place, data, system } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  place.current = '1.1.0';
  await boot(place, system);
  expect([place.current, place.outcome?.ok, place.outcome?.to, textOf(data)]).toEqual(['1.1.0', true, '1.1.0', '1.0.0;1.1.0;']);
}, 60_000);

test('below the version from before nothing is taken back at the start', async () => {
  const { place } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  new Trials(place, true).resume();
  expect(place.trial?.step).toBe('trying');
  new Trials(place).resume();
  expect([place.trial, place.outcome?.ok]).toEqual([null, false]);
}, 60_000);

test('a version from a setup file that never gets ready after a power cut goes back by itself', async () => {
  const { place, system } = await two('silent');
  choose({ place, system }, '1.0.0', '1.1.0');
  await boot(place, system, { longestTrialMs: 1000 });
  expect([place.current, place.outcome?.ok, place.outcome?.reason]).toEqual(['1.0.0', false, 'The new version never got ready']);
}, 60_000);

test('putting back big tables is never cut off, however long it says nothing', async () => {
  const { place, data } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  const end = new AbortController();
  const starts: (string | null)[] = [];
  const over = keepNext(place, { signal: end.signal, signOfLifeMs: 500, longestTrialMs: 500, start: (at) => {
    starts.push(at.now);
    if (at.now === '1.1.0') return { ended: Promise.resolve(1), askToStop: () => {}, kill: () => {} };
    return startKeeper(at, [process.execPath, join(import.meta.dirname, 'slowKeeper.ts'), at.folder, '2000']);
  } });
  await until(() => place.trial === null && place.state?.phase === 'running');
  expect([starts, place.current, place.outcome?.reason]).toEqual([['1.1.0', '1.0.0'], '1.0.0', 'The new version ended with the code 1']);
  expect(textOf(data)).toBe('1.0.0;1.0.0;');
  // And both end when the system asks the one above.
  end.abort();
  expect(await over).toBe(0);
  expect([place.isRunning, place.state?.phase]).toEqual([false, 'stopped']);
}, 60_000);

test('if the new version has passed and then ends, it goes on as the new one', async () => {
  const { place, data } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  const starts: (string | null)[] = [];
  const code = await keepNext(place, { signOfLifeMs: 100, start: (at) => {
    starts.push(at.now);
    at.current = '1.1.0';
    if (starts.length === 2) at.trial = null;
    return { ended: sleep(1200).then(() => 5), askToStop: () => {}, kill: () => { starts.push('killed'); } };
  } });
  expect([code, starts, place.current, textOf(data)]).toEqual([5, ['1.1.0', '1.1.0'], '1.1.0', '1.0.0;']);
}, 60_000);

test('a command that changes something waits until the update is decided', async () => {
  const { place, system } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  let hasWorked = false;
  await expect(whileStopped({ place, system }, () => { hasWorked = true; })).rejects.toThrow('isn\'t decided yet');
  expect([hasWorked, place.trial?.step]).toEqual([false, 'trying']);
}, 60_000);

test('whoever starts it by hand waits as long as big tables are being put back', async () => {
  const { place, data, system } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  const end = new AbortController();
  let keeper: ReturnType<typeof startKeeper> | null = null;
  system.start = () => { keeper = startKeeper(place, [process.execPath, join(import.meta.dirname, 'slowKeeper.ts'), place.folder, '4000', 'above']); };
  atEnd(() => { end.abort(); keeper?.askToStop(); return keeper?.ended; });
  const state = await startAndWait({ place, system, signOfLifeMs: 2500 });
  expect([state.version, state.phase, place.trial, place.outcome?.reason]).toEqual(['1.0.0', 'running', null, 'The update was cut off']);
  expect(textOf(data)).toBe('1.0.0;1.0.0;');
}, 60_000);

test('files that can only be read are put in place too', () => {
  const made = release('1.1.0', 'good');
  chmodSync(join(made, 'server.js'), 0o444);
  expect(() => { flushAll(made); }).not.toThrow();
});

test('if the version before ends while it puts the tables back, it is started again, but not for ever', async () => {
  const { place } = await two();
  tryOut(place, '1.0.0', '1.1.0');
  const starts: (string | null)[] = [];
  expect(await keepNext(place, { start: (at) => { starts.push(at.now); return { ended: Promise.resolve(3), askToStop: () => {}, kill: () => {} }; } })).toBe(3);
  expect(starts).toEqual(['1.1.0', '1.0.0', '1.0.0', '1.0.0', '1.0.0']);
  expect(place.trial?.step).toBe('back');
}, 60_000);

test('a server that falls over while the app is being closed doesn\'t lose the update', async () => {
  const { place, data, settings } = newPlace();
  const end = new AbortController();
  const system = madeUpSystem(place);
  let over: Promise<unknown> = Promise.resolve();
  system.start = () => { over = run(place, { wellMs: 100, signal: end.signal, system }); };
  atEnd(() => { end.abort(); return over; });
  const made = release('1.0.0', 'good');
  appendFileSync(join(made, 'server.js'), '\nsetInterval(() => { if (existsSync(join(data, "die"))) { rmSync(join(data, "die")); process.exit(1); } }, 50);');
  await install({ place, system, release: made, say: () => {}, warn: () => {} }, settings, { autostart: false });
  trust(place);
  const window = place.lockWindow();
  download(place, '1.1.0', packOf('1.1.0', 'good'));
  writeFileSync(join(data, 'wants'), '1.1.0');
  await until(() => place.isWindowAsked('close'));
  writeFileSync(join(data, 'die'), '');
  expect(await over).toBe('next');
  window?.release();
  const work = place.lockWork();
  work?.release();
  expect([work !== null, place.now]).toEqual([true, '1.1.0']);
}, 60_000);

test('something else in place of the download is never read', async () => {
  const { place } = await two();
  trust(place);
  rmSync(place.version('1.1.0'), { recursive: true });
  const pack = packOf('1.1.0', 'good');
  download(place, '1.1.0', pack, { after: Buffer.concat([pack, Buffer.from('more')]) });
  expect(() => { bringDownloaded(place, '1.1.0'); }).toThrow('isn\'t what was signed');
  const list = join(downloadsOf(place), 'Toastable-update.json');
  rmSync(list);
  mkdirSync(list);
  expect(() => { bringDownloaded(place, '1.1.0'); }).toThrow('isn\'t what was signed');
  expect(existsSync(place.version('1.1.0'))).toBe(false);
}, 60_000);

test('a version whose own keeper doesn\'t start is never put in place', async () => {
  const { place } = await two();
  trust(place);
  rmSync(place.version('1.1.0'), { recursive: true });
  const made = release('1.1.0', 'good');
  writeFileSync(join(made, 'manage.js'), 'console.error("not this one"); process.exit(1);');
  download(place, '1.1.0', packed(made, 1));
  expect(() => { bringDownloaded(place, '1.1.0'); }).toThrow('not this one');
  expect(existsSync(place.version('1.1.0'))).toBe(false);
}, 60_000);
