import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, parse } from 'node:path';
import type { Autostart } from './autostart.ts';

/** How a system starts the program by itself. `command` is `Place.command`. */
export interface System {
  /** For pages that say something else on each one. */ readonly kind: 'windows' | 'linux' | 'mac';
  /** A place for the program and one for the data, both of this account, so nobody needs administrator rights. */ usual: { program: string; data: string };
  /** The file a person or the system starts. It finds the version by itself. */ command(folder: string): string;
  /** Leaves a new folder to this account and the administrators. */ closeToOthers(folder: string): void;
  /** Starts with the account or the computer from now on. What runs goes on, and is not started a second time. Throws if something else has this name: that is never written over. */
  register(name: string, command: string): void;
  /** Takes it back, if it is that of `command`. */ unregister(name: string, command: string): void;
  /** The other way round, for an entry that is `on`: it is `off` afterwards, stays known to the system, and what runs goes on. */ switchOff(name: string): void;
  /** What starts under this name, as it was given to `register`. null: nothing, or something that is no ShareTable. On Windows a "?" may stand for letters that aren't English. */ registeredAt(name: string): string | null;
  /** Whether that starts `command` with the account or the computer. */ startsItself(name: string, command: string): Autostart;
  /** Starts it now, on its own, so it goes on when this program ends. `direct`: program and arguments, for when no task or service of `command` is there. */
  start(name: string, command: string, direct: readonly [string, ...string[]]): void;
  /** `command remove`, on its own and without a window, for a program that runs from there itself and is about to end. */ removeLater(command: string): Promise<void>;
  /** For the person, after installing. */ hint: string;
}

/** A program without a window and without a tie to this one. */
export function startAlone([program, ...args]: readonly [string, ...string[]], cwd: string): void {
  // Without the listener, a program that isn't there would end this one. Whoever waits for its signs of life notices.
  spawn(program, args, { cwd, detached: true, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
}

/** The name becomes part of commands and files. */
export const isName = (name: string): boolean => /^[A-Za-z][A-Za-z0-9-]{0,40}$/.test(name);
/** Before anything is written under this name. */
export function needNotForeign(now: Autostart, name: string): void {
  if (now === 'foreign') throw new Error(`Under the name ${name} this computer starts something else by itself. That was left as it is. With --name, ShareTable gets another name`);
}
/** Whether the entry under a name can start this ShareTable. The person may have switched it off: that is about signing in, not about now. */
export const isEntryOurs = (now: Autostart): boolean => now === 'on' || now === 'off';
/** Whether a ShareTable that `register` was given is where it was. Also one that is damaged, or on a disk that isn't connected. Windows may have lost some letters of the path: then nobody can look. */
export function isStillThere(command: string): boolean {
  const folder = dirname(command);
  return command.includes('?') || !existsSync(parse(folder).root) || [command, ...['versions', 'settings.json', 'state.json'].map((name) => join(folder, name))].some((path) => existsSync(path));
}
export const escapeXml = (text: string): string => text.replace(/[<>&"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const NAMED: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export const plainXml = (text: string): string => text.replace(/&(?:#(\d+)|(\w+));/g, (all, code: string | undefined, name: string | undefined) => (code === undefined ? NAMED[name ?? ''] ?? all : String.fromCharCode(Number(code))));

/** Whether two commands are the same file, as far as `registeredAt` can tell. */
export function isSameCommand(a: string, b: string, isWindows = process.platform === 'win32'): boolean {
  // Two folders that differ only in such letters are taken for one.
  const plain = (path: string): string => (isWindows ? path.replace(/[^ -~]+/g, '?').replace(/\?+/g, '?').toLowerCase() : path);
  return plain(a) === plain(b);
}
