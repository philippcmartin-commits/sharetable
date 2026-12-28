import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, copyFileSync, cpSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { copyBeforeRepair } from '../src/dataCopy.ts';
import { lookAt } from '../src/found.ts';
import { stop } from '../src/install.ts';
import type { Job } from '../src/install.ts';
import type { Place } from '../src/place.ts';
import { goOnWith, repair } from '../src/repair.ts';
import { lookAtTables, ownCopy } from '../src/tables.ts';
import { atEnd, folder, keepRunning, madeUpSystem, makeTables, newPlace } from './world.ts';

/** The server is the real one, out of the source, so what it does with a folder isn't assumed. */
const SERVER = pathToFileURL(join(import.meta.dirname, '..', '..', 'server', 'src', 'app', 'main.ts')).href;
vi.setConfig({ testTimeout: process.env['CI'] ? 300_000 : 90_000, hookTimeout: 60_000 });
let port = 25_300 + Math.floor(Math.random() * 500);
const DATABASE = 'sharetable.db';
const soon = (ms = 50): Promise<void> => new Promise((done) => { setTimeout(done, ms); });

function realRelease(at: string): void {
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'manage.js'), '');
  writeFileSync(join(at, 'package.json'), JSON.stringify({ version: '1.0.0', type: 'module' }));
  writeFileSync(join(at, 'server.js'), `if (process.argv.includes('--version')) { console.log('ShareTable 1.0.0'); process.exit(0); }\nawait import(${JSON.stringify(SERVER)});\n`);
  const node = join(at, process.platform === 'win32' ? 'node.exe' : 'node');
  try { linkSync(process.execPath, node); } catch { copyFileSync(process.execPath, node); }
}
const running = async (place: Place): Promise<void> => { while (place.state?.phase !== 'running') await soon(); };
/** Whether the page for the account of the first admin comes, as on a new computer. */
const beginsAnew = async (place: Place): Promise<boolean> => place.isRunning && place.state?.phase === 'running'
  && ((await (await fetch(new URL('/api/v1/setup', place.state.url))).json()) as { needed: boolean }).needed;

/** An installation with an account in it, stopped, as 0.3.0 left it: nothing says that it has tables. */
async function used() {
  const { place, data } = newPlace();
  const release = folder();
  realRelease(release);
  realRelease(place.version('1.0.0'));
  for (const name of ['work', 'program.log']) writeFileSync(join(place.folder, name), '');
  writeFileSync(place.command, 'the command');
  place.settings = { data, port: ++port, name: 'Test' };
  place.beginsIn = data;
  place.current = '1.0.0';
  void keepRunning(place);
  await running(place);
  expect(place.beginsIn).toBeNull();
  const { url = '', setupCode = '' } = place.state ?? {};
  const made = await fetch(new URL('/api/v1/setup', url), { method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ code: setupCode, email: 'zoe@example.org', name: 'Zoe', password: 'a long password for a test' }) });
  const answer = await made.text();
  if (!made.ok) throw new Error(`${made.status} ${answer}`);
  await stop(place);
  const job: Job = { place, system: madeUpSystem(place), release, say: () => {}, warn: () => {}, signOfLifeMs: 15_000 };
  return { place, data, job, wish: { name: 'Test', port: 4300, autostart: false, addToMenu: () => Promise.resolve() } };
}

describe('looking at the tables', () => {
  const filesOf = (data: string) => readdirSync(data).filter((name) => name !== `${DATABASE}-shm`).sort().map((name) => [name, readFileSync(join(data, name)).toString('base64')]);
  it('tells tables of a ShareTable from everything else, and changes nothing', () => {
    const kinds = {
      missing: () => {}, empty: (file: string) => { writeFileSync(file, ''); }, ours: (file: string) => { makeTables(dirname(file), 'x'); },
      damaged: (file: string) => { writeFileSync(file, 'half a letter'); },
      'damaged, with a good beginning': (file: string) => { makeTables(dirname(file), 'x'.repeat(50_000)); truncateSync(file, 8192); },
      'damaged, of another program': (file: string) => { const db = new DatabaseSync(file); db.exec('CREATE TABLE letters (a)'); db.close(); },
      'damaged, because it is a folder': (file: string) => { mkdirSync(file); },
      'empty, because the first start was cut off': (file: string) => { const db = new DatabaseSync(file); db.exec('PRAGMA journal_mode = WAL; CREATE TABLE a (a); DROP TABLE a'); db.close(); },
    };
    for (const [kind, make] of Object.entries(kinds)) {
      const data = join(folder(), 'Zoë 100% #1');
      mkdirSync(data);
      make(join(data, DATABASE));
      const isFile = !kind.includes('folder');
      const before = isFile && filesOf(data);
      expect([kind, lookAtTables(data)]).toEqual([kind, kind.split(',')[0]]);
      expect([kind, isFile && filesOf(data)]).toEqual([kind, before]);
    }
    expect(lookAtTables(join(folder(), 'nowhere', 'at all'))).toBe('missing');
  });
  it('sees what still waits beside the database, while somebody works with it and after that was cut off', () => {
    const [data, cut] = [folder(), folder()];
    const db = new DatabaseSync(join(data, DATABASE));
    try {
      db.exec('PRAGMA journal_mode = WAL');
      expect(lookAtTables(data)).toBe('empty');
      // All of it is only in the file beside the database.
      db.exec('CREATE TABLE settings (a); CREATE TABLE setup (a); CREATE TABLE users (a)');
      const before = filesOf(data);
      expect([lookAtTables(data), filesOf(data)]).toEqual(['ours', before]);
      for (const name of [DATABASE, `${DATABASE}-wal`]) copyFileSync(join(data, name), join(cut, name));
      expect([lookAtTables(cut), filesOf(cut)]).toEqual(['ours', before]);
      // The index of a computer that went off is worth nothing.
      writeFileSync(join(cut, `${DATABASE}-shm`), Buffer.alloc(32_768));
      expect([lookAtTables(cut), filesOf(cut)]).toEqual(['ours', before]);
      db.exec('INSERT INTO users VALUES (1)');
    } finally { db.close(); }
  });
  it('knows a copy that ShareTable made itself, and which folder it is of', () => {
    const data = join(folder(), 'data');
    mkdirSync(data);
    makeTables(data, 'x');
    const copy = copyBeforeRepair(data);
    expect(ownCopy(copy)).toEqual({ real: data });
    for (const name of ['before-update', 'snapshots', join('backups', 'work')]) expect([name, ownCopy(join(data, name))]).toEqual([name, { real: data }]);
    const before = `${data}-before-2026-12-28-10-11-12`;
    cpSync(data, before, { recursive: true });
    expect([ownCopy(before), ownCopy(data)]).toEqual([{ real: data }, null]);
    // The only one that is left, and one that somebody has taken elsewhere.
    renameSync(data, join(dirname(data), 'gone'));
    const own = join(folder(), 'mine');
    cpSync(join(before, 'before-update', 'x', '..'), own, { recursive: true });
    expect([ownCopy(before), ownCopy(own)]).toEqual([null, null]);
    const stick = join(folder(), 'stick');
    mkdirSync(join(stick, 'sharetable-0123456789abcdef', 'copies'), { recursive: true });
    for (const one of [stick, join(stick, 'sharetable-0123456789abcdef'), join(stick, 'sharetable-0123456789abcdef', 'copies')]) expect(ownCopy(one)).toEqual({ real: null });
  });
});

it('a file of the tables with nothing in it is damage, and no reason to open an empty ShareTable', async () => {
  const { place, data, job, wish } = await used();
  // What a full disk, a power cut or a program that cleans up leaves of a file.
  truncateSync(join(data, DATABASE), 0);
  await expect(repair(job, wish)).rejects.toMatchObject({ why: 'tablesDamaged' });
  await keepRunning(place);
  expect([place.state, place.isRunning, readFileSync(join(data, DATABASE)).length]).toMatchObject([{ phase: 'stopped', lack: 'damaged' }, false, 0]);
  // Beside them nothing is begun either, also if somebody wants that.
  await expect(goOnWith(job, { ...wish, tables: data, isEmpty: true })).rejects.toMatchObject({ why: 'tablesUnknown' });
  const fresh = join(folder(), 'fresh');
  await goOnWith(job, { ...wish, tables: fresh, isEmpty: true });
  expect([await beginsAnew(place), place.settings.data, place.beginsIn]).toEqual([true, fresh, null]);
});

it('a start at sign-in makes no new tables where the old ones were, and goes on once they are there', async () => {
  const { place, data, job, wish } = await used();
  const away = join(dirname(data), 'my tables');
  renameSync(data, away);
  // The computer is started before anybody opens the setup file.
  void keepRunning(place);
  while (place.state?.lack === undefined) await soon();
  await soon(1500);
  expect([place.state, existsSync(data), lookAt(job, 'Test')]).toMatchObject([{ phase: 'waiting', lack: 'missing' }, false, { asksForTables: true, lack: 'missing' }]);
  await expect(goOnWith(job, wish)).rejects.toMatchObject({ why: 'tablesMissing' });
  // An empty folder is what a disk leaves on Linux that isn't connected.
  mkdirSync(data);
  await soon(1200);
  expect([place.state.phase, readdirSync(data)]).toEqual(['waiting', []]);
  rmSync(data, { recursive: true });
  renameSync(away, data);
  await running(place);
  expect(await beginsAnew(place)).toBe(false);
  await stop(place);
  // Nobody waits forever.
  renameSync(data, away);
  await keepRunning(place, 200, 700);
  expect([place.state, place.isRunning, existsSync(data)]).toMatchObject([{ phase: 'stopped', lack: 'missing' }, false, false]);
  await goOnWith(job, { ...wish, tables: away });
  expect([await beginsAnew(place), place.settings.data]).toEqual([false, away]);
});

it('a copy that ShareTable made itself is not taken for the tables', async () => {
  const { place, data, job, wish } = await used();
  const { copy } = await repair(job, wish);
  await stop(place);
  writeFileSync(join(place.folder, 'settings.json'), 'damaged');
  // The page says: look for the folder that has "sharetable.db" in it. A search finds this one, too.
  await expect(repair(job, { ...wish, tables: copy ?? '' })).rejects.toMatchObject({ why: 'dataIsCopy', real: data, message: expect.stringContaining(data) as string });
  expect(place.settingsFound).toBeNull();
});

/** Another program for the keeper, as `manage.js run` is one. */
function keeper(place: Place) {
  const url = (path: string): string => pathToFileURL(join(import.meta.dirname, '..', 'src', path)).href;
  const program = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', `const { run } = await import(${JSON.stringify(url('run.ts'))}); const { Place } = await import(${JSON.stringify(url('place.ts'))});
    run(new Place(${JSON.stringify(place.folder)})).then(() => { process.exitCode = 0; }, (error) => { console.error(error.message); process.exitCode = 1; });`], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  const said: string[] = [];
  program.stderr.on('data', (text) => { said.push(String(text)); });
  atEnd(async () => { if (program.exitCode !== null) return; const over = once(program, 'exit'); place.askToStop(); await over; });
  return said;
}
// Windows refuses to put a new file in place of one that somebody is just reading. The setup and the app read this one several times a second, and virus scanners read whatever is new.
it.runIf(process.platform === 'win32')('somebody who reads `state.json` for a while does not end what keeps ShareTable running, and what happened is written later', async () => {
  const { place } = await used();
  const said = keeper(place);
  await running(place);
  const address = place.state?.url ?? '';
  const reading = openSync(join(place.folder, 'state.json'), 'r');
  // Read to the end: Node lets the next request wait for many seconds behind answers that nobody reads.
  await (await fetch(address, { headers: { 'sec-fetch-dest': 'document' } })).text();
  await (await fetch(new URL('/api/v1/session', address))).text();
  await soon(2500);
  expect([place.isRunning, place.state?.arrivedAt]).toEqual([true, null]);
  closeSync(reading);
  while (place.state?.arrivedAt === null) await soon();
  expect([place.isRunning, (await fetch(new URL('/api/v1/setup', address))).ok, said]).toEqual([true, true, []]);
});
