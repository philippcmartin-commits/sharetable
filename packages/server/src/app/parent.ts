import type { Copies } from '../data/backups/copies.ts';

/** What the server tells the program that keeps it running (`packages/setup`). The code for the first admin goes this way and not into a file with everything that was printed. */
export interface RunningMessage { type: 'running'; url: string; setupCode: string | null }
/**
 * The way in for other devices, whenever it changes. `port`: where they connect to this computer. null: they come through a program in front (a proxy).
 * `link`: what brings another computer here. null: nobody would get through right now. `internet`: it is open for the tunnel, at this port for this address.
 */
export interface DoorMessage { type: 'door'; door: { port: number | null; link: string | null; internet?: { address: string; port: number } } | null }
/**
 * The app has started in a browser on this computer, so whoever opened it there knows that it isn't a white page. `at` null: nobody has come so far. That is
 * said once before the server runs, and shows that it will say more.
 */
export interface ArrivedMessage { type: 'arrived'; at: string | null }
/**
 * The last backups and snapshots, once before the server runs and then whenever something about them changes, so that the app of this computer can show them to
 * somebody who isn't signed in. Names of folders and bases, and nothing of what is in them. It never becomes part of an error report.
 */
export interface CopiesMessage { type: 'copies'; copies: Copies }
/** Set by that program. A channel alone says nothing: every program that starts another one may open one. */
export const PARENT_LISTENS = 'SHARETABLE_PARENT_LISTENS';
const isThere = (): boolean => process.send !== undefined && process.env[PARENT_LISTENS] === '1';

/** false: started by hand, nobody listens. */
export function tellParent(message: RunningMessage | DoorMessage | ArrivedMessage | CopiesMessage): boolean {
  if (!isThere()) return false;
  process.send?.(message);
  return true;
}
/** Windows has no signal that asks a program to stop. If the parent is gone, nobody could stop this one any more. */
export function whenParentStops(stop: () => void): void {
  if (!isThere()) return;
  process.on('message', (message) => { if (message === 'stop') stop(); });
  process.on('disconnect', stop);
}
