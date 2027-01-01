import { spawnSync } from 'node:child_process';
import { closeSync, cpSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { flushFolder } from './place.ts';
import type { Place } from './place.ts';
import { Refusal } from './refusal.ts';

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
/** Until this is done, a power cut can leave files with nothing in them, though their names are there. */
export function flushAll(folder: string): void {
  flushFolder(folder);
  for (const one of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const path = join(one.parentPath, one.name);
    if (one.isDirectory()) { flushFolder(path); continue; }
    const file = openSync(path, 'r+');
    try { fsyncSync(file); } finally { closeSync(file); }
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
