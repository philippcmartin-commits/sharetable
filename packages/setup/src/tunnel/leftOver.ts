import { spawnSync } from 'node:child_process';
import type { Place } from '../place.ts';

/**
 * Ends a tunnel whose keeper was killed. On Windows it ends together with the keeper. On Linux and Mac it would go on, and nobody would know of it.
 * The number may belong to another program by now, so it only counts if that one was started with our settings.
 */
export function endLeftOver(place: Place, platform: NodeJS.Platform = process.platform): void {
  try {
    const pid = place.tunnelRuns;
    place.tunnelRuns = null;
    if (platform === 'win32' || pid === null) return;
    const words = spawnSync('ps', ['-p', String(pid), '-ww', '-o', 'args='], { encoding: 'utf8', timeout: 5000 }).stdout; // no text
    if (words.includes(place.tunnelSettings)) process.kill(pid, 'SIGKILL');
  } catch { /* It is gone, or belongs to somebody else. */ }
}
