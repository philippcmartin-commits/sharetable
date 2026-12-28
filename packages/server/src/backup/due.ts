import type { StoredFolder } from '../data/backups/settings.ts';
import { nextAtHour } from '../time/zones.ts';

const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
/** A stick is back soon after it was put in. Everything else that went wrong would only go wrong again right away. */
const RETRY_MISSING_MS = 5 * MINUTE;
const RETRY_MS = HOUR;
/** Without a good copy for this long, somebody has to know. */
export const LATE_MS = 3 * DAY;

/** The last time the daily copy should have begun. */
function lastSlot(nowMs: number, hour: number, zone: string): number {
  // A day can have 25 hours.
  return nextAtHour(nextAtHour(nowMs, hour, zone) - 26 * HOUR, hour, zone);
}
/** Whether this folder should get a copy now: the daily one, one that was missed, the first one, or the first one after a password was set or taken away. */
export function isDue({ good, problem, triedAt }: StoredFolder, { nowMs, hour, zone, encrypted }: { nowMs: number; hour: number; zone: string; encrypted: boolean }): boolean {
  const since = triedAt === null ? Infinity : nowMs - Date.parse(triedAt);
  // A time in the future is from a clock that ran ahead.
  if (problem && since >= 0 && since < (problem.reason === 'folderMissing' ? RETRY_MISSING_MS : RETRY_MS)) return false;
  if (!good || good.encrypted !== encrypted) return true;
  const at = Date.parse(good.at);
  return at < lastSlot(nowMs, hour, zone) || at > nowMs + DAY;
}
