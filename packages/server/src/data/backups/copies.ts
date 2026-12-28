import type { BackupProblem } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { newestSnapshots } from '../moving/snapshots/rows.ts';
import { backupFolders } from './settings.ts';

/** Enough to see that it works. All of them are in ShareTable. */
const PER_BASE = 3;
const MOST_BASES = 30;

export interface Copies {
  /** Where backups go. `good`: the last good one. `problem`: why the last try failed. */
  folders: readonly { path: string; good: { at: string; bytes: number } | null; copies: number; damaged: number; problem: BackupProblem | null }[];
  /** The one with the newest snapshot first. */ bases: readonly { id: string; name: string; snapshots: readonly { at: string; isByHand: boolean }[] }[];
}
/** When the last copies were made and how that went. Names of bases and folders, and nothing of what is in them. */
export const copiesNow = (db: Database): Copies => ({
  folders: backupFolders(db).map(({ path, good, copies, damagedCopies, problem }) => ({ path, good: good && { at: good.at, bytes: good.bytes }, copies, damaged: damagedCopies, problem: problem?.reason ?? null })),
  bases: newestSnapshots(db, PER_BASE, MOST_BASES),
});
