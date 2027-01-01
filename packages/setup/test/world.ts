import { linkSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { afterEach } from 'vitest';
import { Place } from '../src/place.ts';
import { run } from '../src/run.ts';
import type { Ending } from '../src/run.ts';
import type { DoorMessage } from '../../server/src/app/parent.ts';
import type { System } from '../src/systems/system.ts';

const isWindows = process.platform === 'win32';
const ends: (() => Promise<unknown> | void)[] = [];
export const atEnd = (end: () => Promise<unknown> | void): void => { ends.push(end); };
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

export function folder(): string {
  // Windows can name the temp folder in short (`RUNNER~1`), but programs are told its real name.
  const made = mkdtempSync(join(realpathSync.native(tmpdir()), 'toastable-setup-'));
  ends.push(() => { rmSync(made, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  return made;
}

/** The names of real ones, so they are taken for tables of a Toastable. `note`: what a test looks for. */
const TABLES = 'PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF; CREATE TABLE IF NOT EXISTS settings (a); CREATE TABLE IF NOT EXISTS setup (a); CREATE TABLE IF NOT EXISTS users (a); CREATE TABLE IF NOT EXISTS note (text TEXT)';
/** Tables in a folder, with something in them that tells them from others. */
export function makeTables(data: string, text: string): void {
  const db = new DatabaseSync(join(data, 'toastable.db'));
  try { db.exec(TABLES); db.prepare('INSERT INTO note VALUES (?)').run(text); } finally { db.close(); }
}
/** What was written into them, one after the other. Of a file that is no database: what is in it. */
export function textOf(data: string): string {
  const address = pathToFileURL(join(data, 'toastable.db'));
  const raw = readFileSync(address, 'utf8');
  if (!raw.startsWith('SQLite format 3')) return raw;
  address.search = 'immutable=1';
  const db = new DatabaseSync(address, { readOnly: true });
  try { return db.prepare('SELECT text FROM note ORDER BY rowid').all().map(({ text }) => String(text)).join(''); } finally { db.close(); }
}

/** What a made-up server does when it starts. `data` is its folder, `version` its version. */
const BEHAVIOUR = {
  good: 'write(version + ";"); running();',
  /** Harms the data and ends. */ broken: 'writeFileSync(join(data, "toastable.db"), "harmed"); console.error("the change " + version + " failed"); process.exit(1);',
  /** Says that it runs, then ends. */ shaky: 'writeFileSync(join(data, "toastable.db"), "harmed"); running(); setTimeout(() => { console.error("fell over"); process.exit(1); }, 30);',
  /** Ends once, then works. */ second: 'const mark = join(data, "tried"); if (!existsSync(mark)) { writeFileSync(mark, ""); process.exit(3); } running();',
  /** Answers like a server without an admin. */ fresh: 'const { createServer } = await import("node:http"); const port = Number(process.argv[process.argv.indexOf("--port") + 1]);'
    + 'write(""); createServer((_, answer) => { answer.end(JSON.stringify({ needed: !existsSync(join(data, "admin")) })); }).listen(port, "127.0.0.1", () => { process.send({ type: "running", url: "http://localhost:" + port, setupCode: "code-for-the-first" }); });',
  /** Answers, and leaves the tables alone. */ quiet: 'const { createServer } = await import("node:http"); if (!existsSync(join(data, "toastable.db"))) write("empty"); const port = Number(process.argv[process.argv.indexOf("--port") + 1]);'
    + 'createServer((_, answer) => { answer.end(JSON.stringify({ needed: false })); }).listen(port, "127.0.0.1", () => { process.send({ type: "running", url: "http://localhost:" + port }); });',
  /** Ends at once and changes nothing. */ dead: 'console.error("it can not start"); process.exit(1);',
  /** Says how others get in, once before it runs and once after. */ open: 'process.send({ type: "door", door: { port: 4344, link: "first" } }); running(); setTimeout(() => { process.send({ type: "door", door: { port: 4345, link: "second" } }); }, 1500);',
  /** Says at first that nobody has come, then that somebody has, as fast as it can. */ visited: 'process.send({ type: "arrived", at: null }); running(); setTimeout(() => { for (let i = 1; i < 60; i++) process.send({ type: "arrived", at: "2026-12-28T10:00:" + String(i).padStart(2, "0") + ".000Z" }); }, 800);',
  /** Says which copies there are: once before it runs, and something new once after. */
  copies: 'const say = (name) => process.send({ type: "copies", copies: { folders: [], bases: [{ id: "app1", name, snapshots: [] }] } }); say("First"); running(); setTimeout(() => { say("Second"); }, 1500);',
  /** Never gets ready. */ silent: 'setInterval(() => {}, 1000);',
};
export type Behaviour = keyof typeof BEHAVIOUR;

/** The folder `program` of a release, with this Node. */
export function release(version: string, behaviour: Behaviour): string {
  const made = folder();
  writeFileSync(join(made, 'manage.js'), '');
  writeFileSync(join(made, 'package.json'), JSON.stringify({ version, type: 'module' }));
  writeFileSync(join(made, 'server.js'), `import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const version = ${JSON.stringify(version)};
if (process.argv.includes('--version')) { console.log('Toastable ' + version); process.exit(0); }
const data = process.argv[process.argv.indexOf('--data') + 1];
const write = (text) => { const db = new DatabaseSync(join(data, 'toastable.db')); db.exec(${JSON.stringify(TABLES)}); db.prepare('INSERT INTO note VALUES (?)').run(text); db.close(); };
// One that runs has tables.
const running = () => { if (!existsSync(join(data, 'toastable.db'))) write(''); process.send({ type: 'running', url: 'http://localhost:1', setupCode: null }); };
process.on('message', (message) => { if (message === 'stop') process.exit(0); if (message.type === 'notUpdated') writeFileSync(join(data, 'refused'), message.version + ': ' + message.reason); });
// Somebody presses "Update": the file says which version.
if (process.argv[2] === 'start') setInterval(() => { const wants = join(data, 'wants'); if (!existsSync(wants)) return; const wanted = readFileSync(wants, 'utf8'); rmSync(wants); if (wanted) process.send({ type: 'update', version: wanted }); }, 50);
if (process.argv[2] === 'reset-password') {
  if (process.argv[3] !== 'zoe@example.org') { console.error('No account with this address needs that.'); process.exit(1); }
  console.log('Code for a new password, valid for one hour:\\nthe-secret-for-a-new-one');
  process.exit(0);
}
if (process.argv[2].endsWith('-for-internet') || process.argv[2] === 'open-to-internet') {
  if (!existsSync(join(data, 'factor'))) { console.error('No second factor: zoe@example.org'); process.exit(1); }
  if (process.argv[2] === 'open-to-internet') writeFileSync(join(data, 'opened'), process.argv.slice(3, 6).join(' '));
  process.exit(0);
}
if (process.argv[2] === 'leave-internet') {
  writeFileSync(join(data, 'opened'), 'closed');
  console.log(existsSync(join(data, 'network')) ? 'The way in for devices in the own network is back.' : 'Only this computer');
  process.exit(0);
}
// With the file "shut" the port of the door is taken by another program.
const [, opened, at] = /^(https:\\S+) --door-port (\\d+)$/.exec(existsSync(join(data, 'opened')) ? readFileSync(join(data, 'opened'), 'utf8') : '') ?? [];
if (opened && !existsSync(join(data, 'shut'))) process.send?.({ type: 'door', door: { port: null, link: opened + '/join', internet: { address: opened, port: Number(at) } } });
else if (existsSync(join(data, 'network'))) process.send?.({ type: 'door', door: { port: 4343, link: 'https://studio-pc:4343/join' } });
${BEHAVIOUR[behaviour]}
`);
  const node = join(made, isWindows ? 'node.exe' : 'node');
  try { linkSync(process.execPath, node); } catch { copyFileSync(process.execPath, node); }
  return made;
}

/** In place of a task or service: runs in this process, and only what the version says it runs is a program of its own. */
export function madeUpSystem(place: Place, { starts = true, wellMs, kind = 'windows' }: { starts?: boolean; wellMs?: number; kind?: System['kind'] } = {}): System & { registered: string[]; removed: string[]; off: Set<string> } {
  const registered: string[] = [];
  const removed: string[] = [];
  const off = new Set<string>();
  return {
    kind, off, usual: { program: '', data: '' }, hint: '', registered, removed, command: () => 'the command', closeToOthers: () => {},
    register: (name) => { if (!off.delete(name)) registered.push(name); },
    switchOff: (name) => { off.add(name); },
    unregister: (name) => { registered.splice(registered.indexOf(name), 1); },
    registeredAt: (name) => (registered.includes(name) ? place.command : null),
    startsItself: (name) => (!registered.includes(name) ? 'missing' : off.has(name) ? 'off' : 'on'),
    removeLater: (command) => { removed.push(command); return Promise.resolve(); },
    start: () => { if (starts) keepRunning(place, wellMs); },
  };
}
export function keepRunning(place: Place, wellMs = 200, patienceMs?: number): Promise<Ending> {
  const end = new AbortController();
  const over = run(place, { wellMs, signal: end.signal, ...(patienceMs === undefined ? {} : { patienceMs }) });
  ends.push(() => { end.abort(); return over; });
  return over;
}

export function newPlace(): { place: Place; data: string; settings: Place['settings'] } {
  const data = join(folder(), 'data');
  mkdirSync(data);
  return { place: new Place(join(folder(), 'program')), data, settings: { data, port: 0, name: 'Test' } };
}
