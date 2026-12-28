import { lockFile } from '../../db/lock.ts';

/** Keeps everyone else out of a folder with copies, until `release` or the end of the process. null: somebody else is in there. */
export function holdFolder(lockPath: string): { release(): void } | null { return lockFile(lockPath); }
