import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, copyFileSync, cpSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { flushFolder, soon } from './place.ts';
import type { Place } from './place.ts';
import { Refusal } from './refusal.ts';
import type { System } from './systems/system.ts';

/** Programs that look for viruses hold what is new for a moment, and a server that has just ended its own files. */
const TRIES = 20;
const BETWEEN_MS = 250;
const IN_USE = new Set(['EPERM', 'EBUSY', 'EACCES']);

const arrivingOf = (version: string): string => `${version}.arriving`;
const beforeOf = (version: string): string => `${version}.before`;

/** Whether a program runs on this computer at all. null: it does, or else what Windows or another system says. */
export function whyNotRunning(node: string, folder: string, version: string): string | null {
  const { status, stdout, error } = spawnSync(node, [join(folder, 'server.js'), '--version'], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  if (status !== 0 || stdout.trim() !== `Toastable ${version}`) return error?.message ?? '';
  // What keeps it running is a program of its own, and without it nothing else could put things right.
  const keeper = spawnSync(node, [join(folder, 'manage.js'), '--help'], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return keeper.status === 0 ? null : (keeper.error?.message ?? keeper.stderr).trim().slice(-300);
}
/** Only Windows needs the right to write for it. Elsewhere that right does harm: Linux refuses it for a program that runs, and a Mac may no longer trust one. */
const isWindows = process.platform === 'win32';
/** A program that looks for viruses can hold a new file for a moment. If it holds it longer, Windows writes it by itself soon after, and nobody has to be refused for that. */
function flush(path: string): void {
  let file: number;
  try { file = soon(() => openSync(path, isWindows ? 'r+' : 'r'), 200); } catch (error) {
    if (isWindows && (error as NodeJS.ErrnoException).code === 'EBUSY') return;
    throw error;
  }
  try { fsyncSync(file); } finally { closeSync(file); }
}
/** Until this is done, a power cut can leave files with nothing in them, though their names are there. */
export function flushAll(folder: string): void {
  flushFolder(folder);
  for (const one of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const path = join(one.parentPath, one.name);
    if (one.isDirectory()) { flushFolder(path); continue; }
    if (isWindows) {
      // Copied from a disk that can only be read, they can't be written either.
      const { mode } = statSync(path);
      if ((mode & 0o200) === 0) chmodSync(path, mode | 0o200);
    }
    flush(path);
  }
}
export const doesNotRun = (reason: string): Refusal => new Refusal('doesNotRun', `This version doesn't run on this computer. ${reason} Nothing was changed.`.replace('  ', ' '));

/** Byte for byte, with no file more or less, except for what a Mac leaves in each folder that somebody has looked at. A file that can't be read isn't the same. */
export function isSameProgram(a: string, b: string): boolean {
  const listed = (folder: string): string => readdirSync(folder, { recursive: true }).map(String).filter((name) => basename(name) !== '.DS_Store').sort().join('\n');
  const isSameFile = (name: string): boolean => {
    const [one, other] = [statSync(join(a, name)), statSync(join(b, name))];
    // Windows has no right to run a file. Elsewhere a program without it is damaged, too.
    if (one.isDirectory() !== other.isDirectory() || (process.platform !== 'win32' && (one.mode & 0o111) !== (other.mode & 0o111))) return false;
    return one.isDirectory() || (one.size === other.size && readFileSync(join(a, name)).equals(readFileSync(join(b, name))));
  };
  try {
    const names = listed(a);
    return names === listed(b) && names.split('\n').every(isSameFile);
  } catch { return false; }
}

/** Beside the one that is there, and only if it runs. So nothing is touched before the new files are known to be good. */
export function bringBeside(place: Place, release: string, version: string): void {
  const arriving = place.version(arrivingOf(version));
  rmSync(arriving, { recursive: true, force: true, maxRetries: 5 });
  mkdirSync(place.versions, { recursive: true });
  cpSync(release, arriving, { recursive: true });
  flushAll(arriving);
  const reason = whyNotRunning(place.node(arrivingOf(version)), arriving, version);
  if (reason === null) return;
  rmSync(arriving, { recursive: true, force: true, maxRetries: 5 });
  throw doesNotRun(reason);
}

/** The new files in place of those of the same version. true: there were some, and they are kept until `forgetBefore`. Cut off in between, the next repair does it again. */
export async function changePlaces(place: Place, version: string): Promise<boolean> {
  const [folder, arriving, before] = [place.version(version), place.version(arrivingOf(version)), place.version(beforeOf(version))];
  rmSync(before, { recursive: true, force: true, maxRetries: 5 });
  const wereThere = existsSync(folder);
  if (wereThere) await move(folder, before);
  try { await move(arriving, folder); } catch (error) { if (wereThere) renameSync(before, folder); throw error; }
  flushFolder(place.versions);
  return wereThere;
}
/** The server must not run. */
export async function changeBack(place: Place, version: string): Promise<void> {
  await move(place.version(version), place.version(arrivingOf(version)));
  await move(place.version(beforeOf(version)), place.version(version));
}
/** What is still open somewhere goes with the next update. */
export function forgetBefore(place: Place, version: string): void {
  for (const name of [beforeOf(version), arrivingOf(version)]) try { rmSync(place.version(name), { recursive: true, force: true, maxRetries: 5 }); } catch { /* As it says above. */ }
}

/** Windows moves no folder as long as something in it is open. */
async function move(from: string, to: string): Promise<void> {
  for (let left = TRIES; ; left -= 1) {
    try { renameSync(from, to); return; } catch (error) {
      if (!IN_USE.has((error as { code?: string }).code ?? '')) throw error;
      if (left <= 1) throw new Refusal('inUse', `${from} can't be moved, because a program uses it. ${(error as Error).message}`);
    }
    await pause(BETWEEN_MS);
  }
}

/** Windows has no such right. */
const mayRun = (file: string): boolean => process.platform === 'win32' || (statSync(file).mode & 0o100) !== 0;
/** true: something of it was missing or different. */
export function writeCommand(place: Place, system: System, version: string): boolean {
  const text = system.command(place.folder);
  // Windows reads such a file while it runs, so it is only touched if it has to be.
  const isCommandRight = existsSync(place.command) && readFileSync(place.command, 'utf8') === text && mayRun(place.command);
  if (!isCommandRight) { writeFileSync(place.command, text, { mode: 0o755 }); if (process.platform !== 'win32') chmodSync(place.command, 0o755); }
  const launcher = join(place.version(version), 'Toastable.exe');
  if (!existsSync(launcher) || (existsSync(place.launcher) && readFileSync(launcher).equals(readFileSync(place.launcher)))) return !isCommandRight;
  // It only runs for a moment. If this is the moment, the one from before does the same.
  try { copyFileSync(launcher, place.launcher); } catch (error) { if (!existsSync(place.launcher)) throw error; }
  return true;
}
