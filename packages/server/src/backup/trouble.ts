import type { BackupProblem } from '@sharetable/shared';
import { existsSync } from 'node:fs';

/** The work ends, and this is the reason an admin gets to see. */
export class BackupTrouble extends Error {
  readonly reason: BackupProblem;
  constructor(reason: BackupProblem) { super(reason); this.reason = reason; }
}
const REASONS: Readonly<Record<string, BackupProblem>> = { ENOSPC: 'noSpace', EDQUOT: 'noSpace', EACCES: 'notWritable', EPERM: 'notWritable', EROFS: 'notWritable' };

/** Whatever went wrong while writing into this folder. If the folder itself is gone, nothing else is worth saying. */
export function reasonOf(error: unknown, folder: string): BackupProblem {
  if (error instanceof BackupTrouble && error.reason === 'stopped') return 'stopped';
  if (!existsSync(folder)) return 'folderMissing';
  if (error instanceof BackupTrouble) return error.reason;
  return REASONS[String((error as { code?: unknown } | null)?.code)] ?? 'failed';
}
