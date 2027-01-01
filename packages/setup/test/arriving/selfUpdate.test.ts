import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { bringDownloaded, downloadsOf } from '../../src/arriving/arrive.ts';
import { NEXT, keepNext } from '../../src/arriving/keepNext.ts';
import { install } from '../../src/install.ts';
import type { Place } from '../../src/place.ts';
import { run } from '../../src/run.ts';
import { atEnd, madeUpSystem, newPlace, release, textOf } from '../world.ts';
import type { Behaviour } from '../world.ts';
import { download, packOf, stranger, trust } from './signedRelease.ts';

const versions = (place: Place): string[] => readdirSync(place.versions).sort();
const until = async (is: () => boolean, seconds = 30): Promise<void> => {
  for (const end = Date.now() + seconds * 1000; !is(); await new Promise((done) => { setTimeout(done, 20); })) if (Date.now() > end) throw new Error('It never came to that');
};
/** Installed, with a keeper above and, after an update, one below. Both in this process; `tools/build/updateTrial.ts` does it with the real programs. */
async function installed({ wellMs = 300, signOfLifeMs, below }: { wellMs?: number; signOfLifeMs?: number; below?: Parameters<typeof keepNext>[1] } = {}) {
  const { place, data, settings } = newPlace();
  const end = new AbortController();
  const starts: string[] = [];
  let over: Promise<number | string> = Promise.resolve(0);
  const system = madeUpSystem(place);
  system.start = () => {
    over = run(place, { wellMs, signal: end.signal, system }).then(async (ending) => (ending !== 'next' ? ending : keepNext(place, {
      signal: end.signal, ...(signOfLifeMs ? { signOfLifeMs } : {}), ...below,
      start: below?.start ?? (() => {
        starts.push(place.current ?? '');
        const own = new AbortController();
        return { ended: run(place, { wellMs, signal: own.signal, system, isBelow: true }).then((code) => (code === 'next' ? NEXT : 0)), askToStop: () => { own.abort(); }, kill: () => { own.abort(); } };
      }),
    })));
  };
  atEnd(() => { end.abort(); return over; });
  await install({ place, system, release: release('1.0.0', 'good'), say: () => {}, warn: () => {} }, settings, { autostart: false });
  trust(place);
  const press = (version: string): void => { writeFileSync(join(data, 'wants'), version); };
  const refused = (): string => { const file = join(data, 'refused'); return existsSync(file) ? readFileSync(file, 'utf8') : ''; };
  const update = (version: string, behaviour: Behaviour, more?: Parameters<typeof download>[3]): void => { download(place, version, packOf(version, behaviour), more); press(version); };
  return { place, data, starts, press, refused, update, end, over: () => over, database: () => textOf(data) };
}

test('puts a downloaded version in place while it runs, twice, and keeps the one before', async () => {
  const { place, update, starts, database, end, over } = await installed();
  update('1.1.0', 'good');
  await until(() => place.outcome?.to === '1.1.0' && place.trial === null && !versions(place).includes('download'));
  expect([place.current, place.outcome?.ok, place.state?.version, place.state?.phase, versions(place)]).toEqual(['1.1.0', true, '1.1.0', 'running', ['1.0.0', '1.1.0']]);
  // By the keeper that the first update has brought.
  update('1.2.0', 'good');
  await until(() => place.outcome?.to === '1.2.0' && place.trial === null && versions(place).length === 2);
  expect([place.current, versions(place), starts, database()]).toEqual(['1.2.0', ['1.1.0', '1.2.0'], ['1.1.0', '1.2.0'], '1.0.0;1.1.0;1.2.0;']);
  end.abort();
  expect(await over()).toBe(0);
  expect([place.isRunning, place.state?.phase]).toEqual([false, 'stopped']);
}, 60_000);

test.each(['broken', 'shaky'] as const)('a version that is %s goes back, with the data as before', async (behaviour) => {
  const { place, update, starts, database } = await installed({ wellMs: 2000 });
  update('1.1.0', behaviour);
  await until(() => place.outcome?.ok === false && place.state?.phase === 'running' && place.state.version === '1.0.0');
  expect([place.current, place.trial, starts]).toEqual(['1.0.0', null, ['1.1.0', '1.0.0']]);
  expect(place.outcome?.reason).toMatch(behaviour === 'broken' ? 'the change 1.1.0 failed' : 'fell over');
  expect(database()).toBe('1.0.0;1.0.0;');
}, 60_000);

test('a keeper that gives no sign of life is ended, and the version before comes back', async () => {
  const kills: string[] = [];
  let place = null as Place | null;
  const { place: made, update, database, over } = await installed({
    signOfLifeMs: 600, below: {
      start: (at) => {
        const version = at.current ?? '';
        if (version === '1.0.0') return { ended: run(at, { wellMs: 100, isBelow: true, signal: AbortSignal.timeout(4000) }).then(() => 0), askToStop: () => {}, kill: () => {} };
        let end: (code: number) => void = () => {};
        return { ended: new Promise<number>((resolve) => { end = resolve; }), askToStop: () => {}, kill: () => { kills.push(version); end(1); } };
      },
    },
  });
  place = made;
  update('1.1.0', 'good');
  await until(() => place?.outcome?.ok === false && place.state?.phase === 'running');
  expect([kills, place.current, place.outcome?.reason]).toEqual([['1.1.0'], '1.0.0', 'The new version gave no sign of life']);
  expect(database()).toBe('1.0.0;1.0.0;');
  await over();
}, 60_000);

test.each<[string, Parameters<typeof download>[3] & { version?: string; behaviour?: Behaviour }, string]>([
  ['signed by somebody else', { by: stranger }, 'isn\'t signed'], ['signed as an older one', { says: '1.0.5' }, 'no version 1.1.0'], ['changed after it was signed', { after: Buffer.from('another program') }, 'isn\'t the one that was signed'],
  ['older than the one that runs', { version: '0.9.0' }, 'isn\'t newer'], ['the same as the one that runs', { version: '1.0.0' }, 'isn\'t newer'], ['a path', { version: '../../evil', says: '1.1.0' }, 'isn\'t newer'],
])('stays as it is, without a stop, if the version is %s', async (_, { version = '1.1.0', ...more }, reason) => {
  const { place, data, refused, press, database } = await installed();
  download(place, more.says ?? version, packOf('1.1.0', 'good'), { ...more });
  press(version);
  await until(() => refused() !== '');
  expect(refused()).toMatch(reason);
  expect([place.current, place.trial, place.outcome, versions(place).filter((one) => one !== 'download'), database()]).toEqual(['1.0.0', null, null, ['1.0.0'], '1.0.0;']);
  // The next one works all the same.
  rmSync(join(data, 'refused'));
  rmSync(downloadsOf(place), { recursive: true });
  download(place, '1.1.0', packOf('1.1.0', 'good'));
  press('1.1.0');
  await until(() => place.outcome?.ok === true);
}, 60_000);

test('without a key nothing is ever taken', async () => {
  const { place } = await installed();
  writeFileSync(join(place.version('1.0.0'), 'package.json'), JSON.stringify({ version: '1.0.0', type: 'module' }));
  download(place, '1.1.0', packOf('1.1.0', 'good'));
  expect(() => { bringDownloaded(place, '1.1.0'); }).toThrow('isn\'t signed');
  expect(versions(place)).toEqual(['1.0.0', 'download']);
}, 60_000);
test('a program that says it is another version, or doesn\'t run here, is never put beside the others', async () => {
  const { place } = await installed();
  download(place, '1.1.0', packOf('1.2.0', 'good'));
  expect(() => { bringDownloaded(place, '1.1.0'); }).toThrow('It says that it is 1.2.0');
  expect(versions(place)).toEqual(['1.0.0', 'download']);
}, 60_000);
