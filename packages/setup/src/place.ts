import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';
import type { CopiesMessage, DoorMessage } from '../../server/src/app/parent.ts';
import { lockFile } from '../../server/src/db/lock.ts';
import { isName } from './systems/system.ts';
import type { Lack } from './tables.ts';

const isWindows = process.platform === 'win32';
const WORK = 'work';
/** What only a Toastable leaves that has its tables here. The app alone never makes them. */
const TRACES = ['program.log', 'program.log.old', 'outcome.json', 'trial.json', 'swap.json', 'state.json', 'copies.json'] as const;

export interface Settings { /** The data folder. */ data: string; port: number; /** Of the task or service. */ name: string; keyFile?: string; /** The firewall lets others in here since we asked for it. */ openPort?: number }
/** `waiting`: the server ended by itself and is started again after a pause. */
export interface State {
  phase: 'starting' | 'running' | 'waiting' | 'stopped'; version: string; at: string; url?: string; /** Only as long as there is no admin. */ setupCode?: string; problem?: string;
  /** How others get in, as the server says it. null: not at all. */ door?: DoorMessage['door'];
  /** The server isn't started, because of this. The tables would seem to be gone. */ lack?: Lack;
  /** The tunnel to the internet, if there is one. `shut`: Toastable doesn't answer behind it, so it isn't running. */ tunnel?: 'connected' | 'trying' | 'shut';
  /** When Toastable last started in a browser on this computer. null: not yet. Missing: this version doesn't say. */ arrivedAt?: string | null;
}
/** How people on the internet get in, through a tunnel of Cloudflare. `host`: what they type. `name`: of the tunnel, as Cloudflare lists it. */
interface Way { host: string; id: string; name: string; program: string; port: number }
/**
 * An update that isn't decided yet. `back`: it failed, and the old state is being put back. `isWatched`: the version from before watches the new one, and
 * `current` names the old one until the new one has proven itself. So whatever cuts that off, the next start is one of the old version, and it puts everything back.
 */
interface Trial { from: string; to: string; copy: string; step: 'trying' | 'back'; isWatched?: true; /** Why it goes back, if that is known. */ reason?: string }
/** A restored backup that takes the place of the data. Written once it is whole, so whatever is cut off after that is only finished. */
interface Swap { restored: string; before: string }
/** How the last update ended. */
interface Outcome { from: string; to: string; ok: boolean; at: string; reason?: string }

/** The folder where the program is installed. Each version has its own folder in it, and the file `current` names the one that runs. */
export class Place {
  readonly folder: string;
  readonly versions: string;
  constructor(folder: string) { this.folder = folder; this.versions = join(folder, 'versions'); }

  version(version: string): string { return join(this.versions, version); }
  node(version: string): string { return join(this.version(version), isWindows ? 'node.exe' : 'node'); }
  /** What a person or the system starts. It never changes with a version. */
  get command(): string { return join(this.folder, isWindows ? 'Toastable.cmd' : 'toastable'); }
  /** The same as `command run`, without the file in between. */
  get direct(): [string, ...string[]] { return this.directOf(this.current ?? ''); }
  directOf(version: string): [string, ...string[]] { return [this.node(version), join(this.version(version), 'manage.js'), 'run']; }
  get log(): string { return join(this.folder, 'program.log'); }
  /** All of it that isn't a version, to remove it by name and never more. */
  static readonly FILES = [
    'current', 'settings.json', 'state.json', 'trial.json', 'outcome.json', 'swap.json', 'copies.json', 'stop', 'lock', 'lock-journal', 'program.log', 'program.log.old',
    'work', 'work-journal', 'window', 'window-journal', 'window-show', 'window-close', 'untried', 'begin',
    'way.json', 'tunnel.json', 'tunnel.yml', 'tunnel.pid',
  ] as const;

  /** Windows only: starts the app without a black window. It never changes with a version either. */
  get launcher(): string { return join(this.folder, 'Toastable.exe'); }

  /** Only the app is here, on a computer that uses the Toastable of another one. */
  get hasAppOnly(): boolean { const { current } = this; return !this.#hasTraces && current !== null && existsSync(join(this.version(current), 'manage.js')); }
  get isInstalled(): boolean { return this.settingsFound !== null && this.current !== null; }
  /** It was installed, but what says where the tables are, or which version runs, is missing or can't be read. Never to be taken for a new computer. */
  get hasLostRecords(): boolean { return !this.isInstalled && !this.isUntried && this.#hasTraces && this.isOurs; }
  get isThere(): boolean { return this.isInstalled || this.hasLostRecords; }
  get #hasTraces(): boolean { return ['settings.json', ...TRACES].some((name) => existsSync(join(this.folder, name))); }
  /** Installed, but it never ran, not once. Until then everything may still be chosen anew. */
  get isUntried(): boolean { return existsSync(join(this.folder, 'untried')); }
  set isUntried(isSo: boolean) { if (isSo) writeWhole(join(this.folder, 'untried'), ''); else rmSync(join(this.folder, 'untried'), { force: true }); }
  /** The folder where new, empty tables may be made: of a first installation, or because somebody has said so. null: nowhere. It ends with the first start that works. */
  get beginsIn(): string | null { return read(join(this.folder, 'begin')); }
  set beginsIn(data: string | null) { if (data === null) rmSync(join(this.folder, 'begin'), { force: true }); else writeWhole(join(this.folder, 'begin'), data); }
  /** The app is still here afterwards. In this order, so that it is never taken for one that has lost its settings. */
  forgetSettings(): void { for (const name of [...TRACES, 'settings.json', 'untried', 'begin']) rmSync(join(this.folder, name), { force: true }); }
  get current(): string | null { const text = read(join(this.folder, 'current'))?.trim(); return text && isVersion(text) ? text : null; }
  set current(version: string) { writeWhole(join(this.folder, 'current'), `${version}\n`); }
  /** The one that runs just now: another one than `current` only while it is watched. */
  get now(): string | null { const { trial } = this; return trial?.isWatched && trial.step === 'trying' ? trial.to : this.current; }
  get settings(): Settings {
    const settings = this.settingsFound;
    if (!settings) throw new Error(`${this.folder} has no settings.json that can be read, so it isn't clear where the data is. The setup file can repair that.`);
    return settings;
  }
  /** null: missing, or not whole. A folder that is only guessed would be filled with new, empty tables. */
  get settingsFound(): Settings | null {
    const found = this.#json<Partial<Record<keyof Settings, unknown>>>('settings.json');
    const isWhole = typeof found?.data === 'string' && isAbsolute(found.data) && Number.isInteger(found.port) && typeof found.name === 'string' && isName(found.name);
    return isWhole ? found as Settings : null;
  }
  set settings(settings: Settings) { this.#write('settings.json', settings); }
  get state(): State | null { return this.#json('state.json'); }
  set state(state: State) { this.#write('state.json', state); }
  get trial(): Trial | null { return this.#json('trial.json'); }
  set trial(trial: Trial | null) { this.#write('trial.json', trial); }
  get swap(): Swap | null { return this.#json('swap.json'); }
  set swap(swap: Swap | null) { this.#write('swap.json', swap); }
  get outcome(): Outcome | null { return this.#json('outcome.json'); }
  set outcome(outcome: Outcome | null) { this.#write('outcome.json', outcome); }

  /** null: there is no tunnel, or the file isn't whole. */
  get way(): Way | null {
    const found = this.#json<Partial<Way>>('way.json');
    return typeof found?.host === 'string' && typeof found.id === 'string' && typeof found.name === 'string' && typeof found.program === 'string' && typeof found.port === 'number' ? found as Way : null;
  }
  /** The file for the program of Cloudflare first: once the other one is there, it is started. */
  openWay(way: Way, settings: string): void { writeWhole(this.tunnelSettings, settings); this.#write('way.json', way); }
  closeWay(): void { for (const file of [join(this.folder, 'way.json'), this.tunnelKey, this.tunnelSettings]) rmSync(file, { force: true }); }
  /** Whoever has this file can answer in the place of this Toastable. */ get tunnelKey(): string { return join(this.folder, 'tunnel.json'); }
  /** The number of the program that is the tunnel now. */
  get tunnelRuns(): number | null { const found = Number(read(join(this.folder, 'tunnel.pid')) ?? ''); return Number.isInteger(found) && found > 1 ? found : null; }
  set tunnelRuns(pid: number | null) { if (pid === null) rmSync(join(this.folder, 'tunnel.pid'), { force: true }); else writeWhole(join(this.folder, 'tunnel.pid'), String(pid)); }
  get tunnelSettings(): string { return join(this.folder, 'tunnel.yml'); }
  /** The last backups and snapshots, as the server said it. Stays when it is stopped. Names of bases stand in it, so nothing for a report may ever read it. */
  get copies(): CopiesMessage['copies'] | null {
    let found: Partial<CopiesMessage['copies']> | null = null;
    try { found = this.#json('copies.json'); } catch { /* It is being written just now. A page without it is better than none. */ }
    return Array.isArray(found?.folders) && Array.isArray(found.bases) ? found as CopiesMessage['copies'] : null;
  }
  set copies(copies: CopiesMessage['copies']) { this.#write('copies.json', copies); }

  /** A file, because it works the same on every system, and whoever may write here may stop the program anyway. */
  askToStop(): void { writeWhole(join(this.folder, 'stop'), ''); }
  get isAskedToStop(): boolean { return existsSync(join(this.folder, 'stop')); }
  forgetStop(): void { rmSync(join(this.folder, 'stop'), { force: true }); }

  /** Held by a command that changes something, so that two never do at once. The file also says that this folder is ours, from the first moment to the last. */
  lockWork(): { release(): void } | null { mkdirSync(this.folder, { recursive: true, mode: 0o700 }); return lockFile(join(this.folder, WORK)); }
  /** What a first installation or a removal left that was cut off. Only names that are ours, and only where our mark is. */
  get isLeftOver(): boolean { return !this.isInstalled && this.#names.includes(WORK) && this.#hasOnlyOurs; }
  /** Our mark is there, or nothing but files with our names. Also true for no folder at all. */
  get isOurs(): boolean { return this.#names.includes(WORK) || this.#hasOnlyOurs; }
  get #names(): string[] { return existsSync(this.folder) ? readdirSync(this.folder) : []; }
  get #hasOnlyOurs(): boolean {
    const ours = new Set<string>([...Place.FILES.flatMap((name) => [name, `${name}.new`]), 'versions', basename(this.command), basename(this.launcher)]);
    return this.#names.every((name) => ours.has(name));
  }
  /** Files by their names, and those that were being written. The settings go last, so a removal that was cut off isn't taken for damage. `current` stays until the versions are gone, `work` until everything is. */
  dropFiles(): void {
    const names = Place.FILES.filter((name) => name !== 'current' && name !== 'settings.json' && !name.startsWith(WORK));
    for (const name of [...names, 'settings.json']) for (const file of [`${name}.new`, name]) rmSync(join(this.folder, file), { force: true });
  }
  dropRest(): void { for (const path of ['versions', 'current', 'current.new', basename(this.command), basename(this.launcher)]) rmSync(join(this.folder, path), { recursive: true, force: true, maxRetries: 5 }); }

  /** Held as long as the program runs. null: it does. */
  lock(): { release(): void } | null { mkdirSync(this.folder, { recursive: true }); return lockFile(join(this.folder, 'lock')); }
  get isRunning(): boolean { const lock = this.lock(); lock?.release(); return lock === null; }

  /** Held as long as the app is open. null: it is. */
  lockWindow(): { release(): void } | null { mkdirSync(this.folder, { recursive: true, mode: 0o700 }); return lockFile(join(this.folder, 'window')); }
  get isWindowOpen(): boolean { if (!existsSync(join(this.folder, 'window'))) return false; const lock = this.lockWindow(); lock?.release(); return lock === null; }
  /** Said to the app that is open: show yourself (again), with this link or without one; or end, because this folder is going to change. */
  askWindow(what: 'show' | 'close', link = ''): void { writeWhole(join(this.folder, `window-${what}`), link); }
  isWindowAsked(what: 'show' | 'close'): boolean { return existsSync(join(this.folder, `window-${what}`)); }
  /** What the app was asked, once. */
  windowAsked(what: 'show' | 'close'): string | null {
    const file = join(this.folder, `window-${what}`);
    const asked = read(file);
    if (asked !== null) rmSync(file, { force: true });
    return asked;
  }

  #json<T>(name: string): T | null {
    const text = read(join(this.folder, name));
    try { return text ? JSON.parse(text) as T : null; } catch { return null; }
  }
  #write(name: string, value: object | null): void {
    if (value === null) rmSync(join(this.folder, name), { force: true });
    else writeWhole(join(this.folder, name), `${JSON.stringify(value, null, 2)}\n`);
  }
}

/** Becomes a folder and a part of a command, so nothing else gets through. */
export const isVersion = (text: string): boolean => /^\d{1,5}\.\d{1,5}\.\d{1,5}(-[a-z0-9.]{1,30})?$/.test(text) && !text.includes('..') && !text.endsWith('.');

function read(path: string): string | null {
  try { return soon(() => readFileSync(path, 'utf8')); } catch (error) { if ((error as { code?: string }).code === 'ENOENT') return null; throw error; }
}
/** Windows refuses to exchange a file while somebody reads it, and to read one that is just being exchanged. Programs that look for viruses read whatever is new. */
const HELD = new Set(['EPERM', 'EBUSY', 'EACCES']);
const PATIENCE_MS = 1000;
const AGAIN_MS = 20;
/** Nothing else happens meanwhile, so only for a moment. */
export function soon<T>(work: () => T, patienceMs = PATIENCE_MS): T {
  for (const until = Date.now() + patienceMs; ;) {
    try { return work(); } catch (error) { if (!HELD.has((error as { code?: string }).code ?? '') || Date.now() > until) throw error; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, AGAIN_MS);
  }
}
/** Either the old file or the whole new one is there, also after a power cut. */
function writeWhole(path: string, text: string, mode = 0o600): void {
  const arriving = `${path}.new`;
  const file = soon(() => openSync(arriving, 'w', mode));
  try { writeSync(file, text); fsyncSync(file); } finally { closeSync(file); }
  soon(() => { renameSync(arriving, path); });
  flushFolder(dirname(path));
}
/** A new name is only safe once its folder is on the disk. Windows can't do this; there the name is safe with the file. */
export function flushFolder(path: string): void {
  if (process.platform === 'win32') return;
  const folder = openSync(path, 'r');
  try { fsyncSync(folder); } finally { closeSync(folder); }
}
