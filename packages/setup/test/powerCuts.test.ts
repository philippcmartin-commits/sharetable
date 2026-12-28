import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { lockFile } from '../../server/src/db/lock.ts';
import { copyBeforeInstall, copyBeforeRepair, copyBeforeUpdate, putBack } from '../src/dataCopy.ts';
import { install, remove } from '../src/install.ts';
import { Trials } from '../src/trial.ts';
import { madeUpSystem, newPlace, release } from './world.ts';

/** The power goes off at the n-th change on the disk. `free`: bytes, if a test says so. `isFull`: it was said to have more than it has. */
const power = vi.hoisted(() => ({ left: Infinity, free: null as number | null, isFull: false }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const cut = <A extends unknown[], R>(run: (...given: A) => R) => (...given: A): R => {
    if (power.left <= 0) throw new Error('power cut');
    power.left -= 1;
    return run(...given);
  };
  // Without copying the 90 MB of Node each time.
  const link = (from: string, to: string): void => { real.mkdirSync(to); for (const name of real.readdirSync(from)) real.linkSync(`${from}/${name}`, `${to}/${name}`); };
  return { ...real, cpSync: cut(link), copyFileSync: cut((from: string, to: string) => { real.copyFileSync(from, to); if (power.isFull) throw Object.assign(new Error('full'), { code: 'ENOSPC' }); }),
    statfsSync: (path: string) => (power.free === null ? real.statfsSync(path) : { bavail: power.free, bsize: 1 }), renameSync: cut(real.renameSync), rmSync: ((path, options) => { if (real.existsSync(path)) cut(real.rmSync)(path, options); }) as typeof real.rmSync, writeFileSync: cut(real.writeFileSync), mkdirSync: cut(real.mkdirSync) };
});

/** Whether the new version runs at all is tried in `install.test.ts`. */
vi.mock('node:child_process', async (original) => ({ ...await original<typeof import('node:child_process')>(), spawnSync: () => ({ status: 0, stdout: 'ShareTable 1.0.0' }) }));

const read = (path: string): string | null => (existsSync(path) ? readFileSync(path, 'utf8') : null);
function world(): ReturnType<typeof newPlace> & { files: () => (string | null)[] } {
  const made = newPlace();
  const { place, data, settings } = made;
  mkdirSync(place.folder);
  place.settings = settings;
  place.current = '1.0.0';
  writeFileSync(join(data, 'sharetable.db'), 'old');
  writeFileSync(join(data, 'sharetable.db-wal'), 'old wal');
  writeFileSync(join(data, 'encryption.key'), 'old key');
  return { ...made, files: () => ['sharetable.db', 'sharetable.db-wal', 'encryption.key'].map((name) => read(join(data, name))) };
}
/** Runs `work` with the power going off after 0, 1, 2 … steps, until it comes through. Returns how often it was cut. */
function cutEverywhere(prepare: () => { work: () => void; check: () => void }): number {
  for (let after = 0; ; after += 1) {
    power.left = Infinity;
    const { work, check } = prepare();
    power.left = after;
    let isCut = false;
    try { work(); } catch (error) { if ((error as Error).message !== 'power cut') throw error; isCut = true; }
    power.left = Infinity;
    check();
    if (!isCut) return after;
  }
}

test('going back can be cut off at any step, and the next start ends it', () => {
  const cuts = cutEverywhere(() => {
    const { place, data, files } = world();
    const copy = copyBeforeUpdate(data, '1.0.0');
    place.trial = { from: '1.0.0', to: '2.0.0', copy, step: 'trying' };
    place.current = '2.0.0';
    for (const [name, text] of [['sharetable.db', 'new'], ['sharetable.db-wal', 'new wal'], ['sharetable.db-shm', 'new shm'], ['encryption.key', 'new key']] as const) writeFileSync(join(data, name), text);
    return {
      work: () => { new Trials(place).back('it failed'); },
      check: () => {
        const isUndecided = place.trial?.step === 'trying';
        new Trials(place).resume();
        // Cut before the first word of it was written: then the new version simply gets another chance.
        if (isUndecided) { expect(place.current).toBe('2.0.0'); return; }
        expect([place.current, place.trial, ...files()]).toEqual(['1.0.0', null, 'old', 'old wal', 'old key']);
        expect(existsSync(join(data, 'sharetable.db-shm'))).toBe(false);
      },
    };
  });
  expect(cuts).toBeGreaterThan(8);
});

test('a copy that was cut off is never put back', () => {
  const cuts = cutEverywhere(() => {
    const { data, files } = world();
    const at = new Date();
    let copy: string | null = null;
    return {
      work: () => { copy = copyBeforeUpdate(data, '1.0.0', at); },
      check: () => {
        const name = copy ?? `1.0.0-${at.toISOString().replace(/[:.]/g, '-')}`;
        try { putBack(data, name); } catch (error) { expect((error as Error).message).toContain('isn\'t complete'); }
        expect(files()).toEqual(['old', 'old wal', 'old key']);
      },
    };
  });
  expect(cuts).toBeGreaterThan(3);
});

test('an update that was cut off before the new version was chosen is forgotten', () => {
  const { place } = world();
  place.trial = { from: '1.0.0', to: '2.0.0', copy: 'none', step: 'trying' };
  new Trials(place).resume();
  expect([place.trial, place.current]).toEqual([null, '1.0.0']);
});

test('an update that has passed is never undone, also if the power goes off while that is written down', () => {
  const cuts = cutEverywhere(() => {
    const { place, data } = world();
    place.trial = { from: '1.0.0', to: '2.0.0', copy: copyBeforeUpdate(data, '1.0.0'), step: 'trying' };
    place.current = '2.0.0';
    writeFileSync(join(data, 'sharetable.db'), 'new');
    return {
      work: () => { new Trials(place).passed(); },
      check: () => {
        const hasPassed = place.outcome?.ok === true;
        const next = new Trials(place);
        next.resume();
        if (!hasPassed) return;
        next.failed('one'); next.failed('two');
        expect([place.current, place.trial, read(join(data, 'sharetable.db'))]).toEqual(['2.0.0', null, 'new']);
      },
    };
  });
  expect(cuts).toBe(2);
});

/** Like `cutEverywhere`, for work that takes its time. */
async function cutOff(after: number, work: () => Promise<unknown>): Promise<boolean> {
  power.left = after;
  try { await work(); return false; } catch (error) { return (error as Error).message.includes('power cut'); } finally { power.left = Infinity; }
}
test('installing and removing can be cut off at any step and done again, and nothing else in the folder is touched', async () => {
  const from = release('1.0.0', 'good');
  for (let [after, isCut] = [0, true]; isCut; after += 1) {
    const { place, data, settings } = newPlace();
    writeFileSync(join(data, 'letter.txt'), 'mine');
    const job = { place, system: madeUpSystem(place, { starts: false }), release: from, say: () => {}, warn: () => {}, signOfLifeMs: 1 };
    // Nothing is started here, which is what it says at the end.
    const put = (): Promise<unknown> => install(job, { ...settings, port: 4398 }, { autostart: false }).catch((error: unknown) => { if (!(error as Error).message.includes('did not start')) throw error; });
    isCut = await cutOff(after, put);
    if (!place.isInstalled) await put();
    expect([after, place.isInstalled, existsSync(join(place.versions, '1.0.0', 'server.js'))]).toEqual([after, true, true]);
    writeFileSync(place.log, '');
    const isRemovalCut = await cutOff(after, () => remove(place, job.system));
    // Half removed is no damage that somebody would be asked about.
    expect([after, place.hasLostRecords]).toEqual([after, false]);
    if (isRemovalCut) await remove(place, job.system);
    // What the command does last, cut off as well.
    await cutOff(after % 4, async () => { place.dropRest(); });
    await put();
    expect([place.isInstalled, readFileSync(join(data, 'letter.txt'), 'utf8')]).toEqual([true, 'mine']);
    if (after > 60) throw new Error('It never came through');
  }
}, 60_000);

test('a disk that is too full for a copy is called that, and half a copy does not stay on it', () => {
  const { data, files } = world();
  power.free = 1000;
  expect(() => copyBeforeRepair(data)).toThrow(expect.objectContaining({ why: 'fullForCopy' }) as Error);
  power.free = null;
  power.isFull = true;
  expect(() => copyBeforeRepair(data)).toThrow(expect.objectContaining({ why: 'fullForCopy' }) as Error);
  power.isFull = false;
  expect([readdirSync(join(data, 'before-update')), files()]).toEqual([[], ['old', 'old wal', 'old key']]);
});

test('only the last two copies of updates stay, and none is made while the data is used', () => {
  const { data } = world();
  const names = [1, 2, 3].map((day) => copyBeforeUpdate(data, `1.0.${day}`, new Date(2026, 0, day)));
  expect(names.map((name) => existsSync(join(data, 'before-update', name)))).toEqual([false, true, true]);
  // Those of a repair or an installation are of no version, and the person was told that they may delete them.
  const others = [copyBeforeInstall(data), basename(copyBeforeRepair(data))];
  const newest = [4, 5].map((day) => copyBeforeUpdate(data, `1.0.${day}`, new Date(2027, 0, day)));
  expect(readdirSync(join(data, 'before-update')).sort()).toEqual([...newest, ...others].sort());
  const server = lockFile(join(data, 'lock'));
  expect(() => copyBeforeUpdate(data, '1.0.4')).toThrow('Another program is using');
  expect(() => { putBack(data, names[2] ?? ''); }).toThrow('Another program is using');
  server?.release();
});
