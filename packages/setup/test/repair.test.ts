import { copyFileSync, existsSync, linkSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { install, stop, update } from '../src/install.ts';
import type { Job } from '../src/install.ts';
import { Place } from '../src/place.ts';
import type { Settings } from '../src/place.ts';
import { repair } from '../src/repair.ts';
import type { Trouble } from '../src/refusal.ts';
import type { Autostart } from '../src/systems/autostart.ts';
import { folder, keepRunning, madeUpSystem, makeTables, newPlace, release, textOf } from './world.ts';
import type { Behaviour } from './world.ts';

let port = 24_100;
/** What an installation leaves, without the minute it takes. `toastable.db` has tables that no test may change. */
function installed({ version = '1.0.0', behaviour = 'quiet', given = release(version, 'quiet'), autostart = 'on' }: { version?: string; behaviour?: Behaviour; given?: string; autostart?: Autostart } = {}) {
  const { place, data } = newPlace();
  const settings: Settings = { data, port: ++port, name: 'Test', openPort: 4343 };
  makeTables(data, 'the tables');
  writeFileSync(join(data, 'toastable.db-wal'), 'the last changes');
  writeFileSync(join(data, 'encryption.key'), 'the key');
  mkdirSync(join(data, 'attachments'));
  writeFileSync(join(data, 'attachments', 'a'), 'a picture');
  const put = (name: string, from: string): void => {
    mkdirSync(place.version(name), { recursive: true });
    // Node as a link, because it has 90 MB. The rest as copies, which a test may damage.
    for (const file of readdirSync(from)) if (join(place.version(name), file) === place.node(name)) linkSync(join(from, file), place.node(name)); else copyFileSync(join(from, file), join(place.version(name), file));
  };
  mkdirSync(place.folder);
  put(version, behaviour === 'quiet' ? given : release(version, behaviour));
  for (const name of ['work', 'program.log']) writeFileSync(join(place.folder, name), '');
  writeFileSync(place.command, 'the command', { mode: 0o755 });
  place.settings = settings;
  place.current = version;
  place.state = { phase: 'stopped', version, at: new Date().toISOString(), url: `http://localhost:${settings.port}` };
  const said: Trouble[] = [];
  const registered: string[] = [];
  const base = madeUpSystem(place);
  const system = { ...base, startsItself: () => autostart, register: (name: string) => { registered.push(name); } };
  const job: Job = { place, system, release: given, say: () => {}, warn: (trouble) => { said.push(trouble); }, signOfLifeMs: 5000 };
  const menu: string[] = [];
  // Not the usual port: a real Toastable of whoever runs the tests may be there.
  const wish = { name: 'Test', port: ++port, autostart: false, answerMs: 1500, addToMenu: () => { menu.push('menu'); return Promise.resolve(); } };
  /** Everything in the folder of the tables that was there before. */
  const tables = (): string[] => [textOf(data), ...['toastable.db-wal', 'encryption.key', 'attachments/a'].map((name) => readFileSync(join(data, name), 'utf8'))];
  return { place, data, settings, job, wish, said, registered, menu, tables, put, broken: (name: string) => join(place.version(version), name) };
}
const TABLES = ['the tables', 'the last changes', 'the key', 'a picture'];
const NOTHING = { files: false, command: false, current: false, settings: false };

const damages: [string, (world: ReturnType<typeof installed>) => void, Partial<typeof NOTHING>][] = [
  ['nothing at all', () => {}, {}],
  ['no server.js', ({ broken }) => { rmSync(broken('server.js')); }, { files: true }],
  ['a damaged server.js of the same length', ({ broken }) => { const text = readFileSync(broken('server.js'), 'utf8'); writeFileSync(broken('server.js'), `#${text.slice(1)}`); }, { files: true }],
  ['half a folder', ({ broken }) => { for (const name of ['manage.js', 'package.json']) rmSync(broken(name)); }, { files: true }],
  ['no Node', ({ place }) => { rmSync(place.node('1.0.0')); }, { files: true }],
  ['no folder of the version', ({ place }) => { rmSync(place.versions, { recursive: true }); }, { files: true }],
  ['no command', ({ place }) => { rmSync(place.command); }, { command: true }],
  ['another command', ({ place }) => { writeFileSync(place.command, 'something else'); }, { command: true }],
  ['no current', ({ place }) => { rmSync(join(place.folder, 'current')); }, { current: true }],
  ['a current that is no version', ({ place }) => { writeFileSync(join(place.folder, 'current'), '../../x'); }, { current: true }],
  ['neither mark nor log', ({ place }) => { for (const name of ['work', 'program.log', 'state.json']) rmSync(join(place.folder, name)); }, {}],
];
it.each(damages)('puts back what is missing, says so, and leaves tables and settings alone: %s', async (_, damage, put) => {
  const world = installed();
  const { place, data, settings, job, wish, tables } = world;
  damage(world);
  const done = await repair(job, wish);
  expect(done).toMatchObject({ ...NOTHING, ...put, data, autostart: 'kept', state: { phase: 'running', version: '1.0.0' } });
  expect([tables(), place.settings, place.current, readFileSync(place.command, 'utf8'), readdirSync(place.versions), world.menu, world.registered]).toEqual([TABLES, settings, '1.0.0', 'the command', ['1.0.0'], ['menu'], []]);
  for (const name of readdirSync(job.release)) expect([name, existsSync(world.broken(name))]).toEqual([name, true]);
  // The copy is whole, and lies beside the tables.
  expect(done.copy?.startsWith(join(data, 'before-update', 'repair-'))).toBe(true);
  expect([textOf(done.copy ?? ''), ...['toastable.db-wal', 'encryption.key'].map((name) => readFileSync(join(done.copy ?? '', name), 'utf8'))]).toEqual(TABLES.slice(0, 3));
});

it('stops a server that runs, repairs, and starts it again', async () => {
  const { place, job, wish, broken, tables } = installed();
  void keepRunning(place);
  while (place.state?.phase !== 'running') await new Promise((done) => { setTimeout(done, 20); });
  const since = place.state.at;
  rmSync(broken('manage.js'));
  const { state } = await repair(job, wish);
  expect([state.phase, state.at > since, existsSync(broken('manage.js')), tables()]).toEqual(['running', true, true, TABLES]);
});

describe('the tables are never at risk', () => {
  const lose = {
    missing: (place: Place) => { rmSync(join(place.folder, 'settings.json')); },
    unreadable: (place: Place) => { writeFileSync(join(place.folder, 'settings.json'), '{"data": "C:\\\\Us'); },
    'without a folder': (place: Place) => { writeFileSync(join(place.folder, 'settings.json'), '{"port": 24099, "name": "Test"}'); },
    'with half a path': (place: Place) => { writeFileSync(join(place.folder, 'settings.json'), '{"data": "tables", "port": 24099, "name": "Test"}'); },
  };
  it.each(Object.entries(lose))('settings that are %s: it asks, and until then nothing changes', async (_, damage) => {
    const { place, data, settings, job, wish, tables } = installed();
    damage(place);
    const files = (): string[] => readdirSync(place.folder).sort();
    const before = files();
    // Tables in the usual folder may be those of another Toastable, so they are no answer either.
    const usual = { program: place.folder, data: folder() };
    makeTables(usual.data, 'other tables');
    await expect(repair({ ...job, system: { ...job.system, usual } }, wish)).rejects.toMatchObject({ why: 'tablesUnknown' });
    const empty = join(folder(), 'new');
    await expect(repair(job, { ...wish, tables: empty })).rejects.toMatchObject({ why: 'tablesUnknown', message: expect.stringContaining('no whole tables') as string });
    // Also the other commands never take this computer for a new one.
    await expect(install(job, { ...settings, data: empty }, { autostart: false })).rejects.toMatchObject({ why: 'tablesUnknown' });
    await expect(update({ ...job, release: release('1.1.0', 'quiet') })).rejects.toMatchObject({ why: 'tablesUnknown' });
    expect([files(), existsSync(empty), tables(), readdirSync(data).includes('before-update')]).toEqual([before, false, TABLES, false]);
    // The port that people know stands in what the server said last.
    expect(await repair(job, { ...wish, tables: data })).toMatchObject({ settings: true, data });
    expect([place.settings, tables()]).toEqual([{ data, port: settings.port, name: 'Test' }, TABLES]);
  });
  it('says when the tables are gone from their folder, in place of making new ones there', async () => {
    const { place, data, settings, job, wish } = installed();
    const gone = join(folder(), 'on a disk that is not plugged in');
    place.settings = { ...settings, data: gone };
    await expect(repair(job, wish)).rejects.toMatchObject({ why: 'tablesMissing', message: expect.stringContaining(gone) as string });
    expect(existsSync(gone)).toBe(false);
    await repair(job, { ...wish, tables: data });
    expect(place.settings).toEqual(settings);
  });
  it('begins with empty tables only if somebody says so, and never among other things', async () => {
    const { place, job, wish, tables } = installed();
    lose.missing(place);
    const letters = folder();
    writeFileSync(join(letters, 'letter.txt'), 'mine');
    await expect(repair(job, { ...wish, tables: letters, isEmpty: true })).rejects.toMatchObject({ why: 'tablesUnknown' });
    const fresh = join(folder(), 'fresh');
    expect(await repair(job, { ...wish, tables: fresh, isEmpty: true })).toMatchObject({ data: fresh, copy: null });
    expect([readdirSync(letters), tables()]).toEqual([['letter.txt'], TABLES]);
  });
  it('moves no tables: another folder than the one of the settings is refused', async () => {
    const { data, job, wish } = installed();
    await expect(repair(job, { ...wish, tables: folder() })).rejects.toThrow(`The tables are in ${data}, and they stay there`);
  });
  it('finishes a restored backup that was cut off, in the folder that it belongs to', async () => {
    const { place, data, job, wish } = installed();
    const swap = { restored: `${data}-restored-x`, before: `${data}-before-x` };
    mkdirSync(swap.restored);
    makeTables(swap.restored, 'the backup');
    place.swap = swap;
    await repair(job, wish);
    expect([textOf(data), textOf(swap.before)]).toEqual(['the backup', 'the tables']);
    await stop(place);
    // With the settings lost and another folder named, nothing changes places.
    const other = installed();
    mkdirSync(swap.restored);
    place.swap = swap;
    lose.missing(place);
    await repair(job, { ...wish, tables: other.data });
    expect([place.swap, existsSync(swap.restored), other.tables()]).toEqual([null, true, TABLES]);
  });
  it('drops no copy, however often it is done', async () => {
    const { data, job, wish } = installed();
    for (let i = 0; i < 3; i += 1) await repair(job, wish);
    expect(readdirSync(join(data, 'before-update'))).toHaveLength(3);
  });
});

describe('starting by itself', () => {
  it.each([['on', false, 'kept', []], ['on', true, 'kept', []], ['damaged', false, 'back', ['Test']], ['foreign', false, 'off', []], ['off', false, 'off', []], ['missing', false, 'off', []], ['off', true, 'on', ['Test']], ['missing', true, 'on', ['Test']]] as const)('%s, wished: %s', async (autostart, wished, says, asked) => {
    const { job, wish, registered } = installed({ autostart });
    expect((await repair(job, { ...wish, autostart: wished })).autostart).toBe(says);
    expect(registered).toEqual(asked);
  });
  it('goes on without it, and without the menu, and says so', async () => {
    const { job, wish, said } = installed({ autostart: 'missing' });
    const system = { ...job.system, register: () => { throw new Error('not allowed'); } };
    expect(await repair({ ...job, system }, { ...wish, autostart: true, addToMenu: () => Promise.reject(new Error('no menu')) })).toMatchObject({ autostart: 'refused', state: { phase: 'running' } });
    expect(said).toEqual(['autostart', 'menu']);
  });
});

describe('when it still does not work', () => {
  it('says why, and the files that were damaged are whole all the same', async () => {
    const world = installed({ given: release('1.0.0', 'dead') });
    rmSync(world.broken('server.js'), { force: true });
    await expect(repair(world.job, world.wish)).rejects.toMatchObject({ why: 'stillBroken', message: expect.stringMatching(/it can not start[^]*The tables are in [^]*a copy from before the repair/) as string });
    expect([existsSync(world.broken('server.js')), world.tables(), world.place.settings]).toEqual([true, TABLES, world.settings]);
  });
  it('brings the files back that did run', async () => {
    const world = installed();
    const { place, job, wish, broken } = world;
    void keepRunning(place);
    while (place.state?.phase !== 'running') await new Promise((done) => { setTimeout(done, 20); });
    const ran = readFileSync(broken('server.js'), 'utf8');
    await expect(repair({ ...job, release: release('1.0.0', 'dead') }, wish)).rejects.toThrow('The files from before are back');
    expect([readFileSync(broken('server.js'), 'utf8'), world.tables()]).toEqual([ran, TABLES]);
    while (place.state.phase !== 'running') await new Promise((done) => { setTimeout(done, 20); });
  });
  it('a server that runs and answers nobody is not repaired', async () => {
    const { place, job, wish } = installed({ given: release('1.0.0', 'open') });
    await expect(repair(job, { ...wish, answerMs: 300 })).rejects.toThrow(/doesn't answer/);
    expect(place.isInstalled).toBe(true);
  });
  it('a file that does not run on this computer changes nothing', async () => {
    const { place, job, wish, broken, tables } = installed();
    const wrong = release('1.0.0', 'quiet');
    writeFileSync(join(wrong, 'server.js'), 'process.exit(5)');
    rmSync(broken('manage.js'));
    await expect(repair({ ...job, release: wrong }, wish)).rejects.toMatchObject({ why: 'doesNotRun' });
    expect([readdirSync(place.versions), existsSync(broken('manage.js')), tables()]).toEqual([['1.0.0'], false, TABLES]);
  });
  it('an update that was not decided yet still ends as an update', async () => {
    const { place, data, job, wish, put } = installed({ version: '1.1.0', given: release('1.1.0', 'dead') });
    put('1.0.0', release('1.0.0', 'quiet'));
    mkdirSync(join(data, 'before-update', 'old'), { recursive: true });
    makeTables(join(data, 'before-update', 'old'), 'the tables before the update');
    writeFileSync(join(data, 'before-update', 'old', 'complete'), '');
    place.trial = { from: '1.0.0', to: '1.1.0', copy: 'old', step: 'trying' };
    await expect(repair(job, wish)).rejects.toMatchObject({ why: 'wentBack', message: expect.stringContaining('it can not start') as string });
    expect([place.current, place.trial, textOf(data)]).toEqual(['1.0.0', null, 'the tables before the update']);
  });
});

describe('what it leaves alone', () => {
  it('another version, an installed one, a folder of somebody else, two at once', async () => {
    const { place, job, wish, tables } = installed();
    for (const version of ['0.9.0', '1.1.0']) await expect(repair({ ...job, release: release(version, 'quiet') }, wish)).rejects.toThrow('Only the same version can repair it');
    await expect(repair({ ...job, release: place.version('1.0.0') }, wish)).rejects.toThrow('Open the setup file and choose "Repair"');
    const lock = place.lockWork();
    await expect(repair(job, wish)).rejects.toMatchObject({ why: 'busy' });
    lock?.release();
    expect([tables(), place.isRunning]).toEqual([TABLES, false]);

    // Another program can have files with these names, too.
    const strange = folder();
    for (const name of ['settings.json', 'state.json', 'letter.txt']) writeFileSync(join(strange, name), 'mine');
    const there = new Place(strange);
    await expect(repair({ ...job, place: there }, wish)).rejects.toThrow('There is no Toastable in');
    expect([readdirSync(strange).sort(), there.isThere]).toEqual([['letter.txt', 'settings.json', 'state.json'], false]);
  });
  it('is found by its task when somebody has deleted the whole folder', async () => {
    const { place, data, job, wish, tables } = installed();
    rmSync(place.folder, { recursive: true });
    await expect(repair(job, wish)).rejects.toThrow('There is no Toastable in');
    const known = { ...job, system: { ...job.system, registeredAt: () => place.command } };
    await expect(repair(known, wish)).rejects.toMatchObject({ why: 'tablesUnknown' });
    expect(await repair(known, { ...wish, port: ++port, tables: data })).toMatchObject({ files: true, command: true, current: true, settings: true });
    expect([tables()]).toEqual([TABLES]);
  });
});

describe('an update over a damaged one', () => {
  it.each(damages.slice(1))('works: %s', async (_, damage) => {
    const world = installed();
    damage(world);
    expect(await update({ ...world.job, release: release('1.1.0', 'quiet') })).toMatchObject({ phase: 'running', version: '1.1.0' });
    expect([world.place.current, world.place.settings, world.tables()]).toEqual(['1.1.0', world.settings, TABLES]);
  });
  it('takes the place of an update that is not decided and can not run any more, and can still go back to the tables from before both', async () => {
    const undecided = (): ReturnType<typeof installed> => {
      const world = installed({ version: '1.1.0' });
      world.put('1.0.0', release('1.0.0', 'quiet'));
      mkdirSync(join(world.data, 'before-update', 'old'), { recursive: true });
      makeTables(join(world.data, 'before-update', 'old'), 'the tables before the update');
      writeFileSync(join(world.data, 'before-update', 'old', 'complete'), '');
      world.place.trial = { from: '1.0.0', to: '1.1.0', copy: 'old', step: 'trying' };
      rmSync(world.broken('server.js'));
      return world;
    };
    const one = undecided();
    expect(await update({ ...one.job, release: release('1.2.0', 'quiet') })).toMatchObject({ phase: 'running', version: '1.2.0' });
    expect([one.place.trial, one.place.outcome, one.tables()]).toMatchObject([null, { from: '1.0.0', to: '1.2.0', ok: true }, TABLES]);
    const two = undecided();
    await expect(update({ ...two.job, release: release('1.2.0', 'broken') })).rejects.toMatchObject({ why: 'wentBack' });
    expect([two.place.current, two.place.trial, textOf(two.data)]).toEqual(['1.0.0', null, 'the tables before the update']);
    // The undecided one has harmed them: the new one gets those from before.
    const three = undecided();
    writeFileSync(join(three.data, 'toastable.db'), 'harmed');
    expect(await update({ ...three.job, release: release('1.2.0', 'quiet') })).toMatchObject({ version: '1.2.0' });
    expect(textOf(three.data)).toBe('the tables before the update');
  });
  it('says why the new one failed if the old one can not run either, and the tables are as before', async () => {
    const { place, job, broken, tables } = installed();
    rmSync(broken('server.js'));
    await expect(update({ ...job, release: release('1.1.0', 'broken') })).rejects.toThrow(/1\.0\.0, which was here before, doesn't either.*the change 1\.1\.0 failed/s);
    expect([place.current, place.trial, tables()]).toEqual(['1.0.0', null, TABLES]);
  });
});
