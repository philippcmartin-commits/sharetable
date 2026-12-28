import type { StoredFolder } from '../data/backups/settings.ts';
import type { Warning } from '../data/backups/warnings.ts';
import { LATE_MS } from './due.ts';

const GB = 1_000_000_000;
/** Below the first one it begins, above the second one it ends. With one number it would come and go all day. */
const [LOW, ENOUGH] = [5 * GB, 6 * GB];
interface State {
  nowMs: number; folders: readonly StoredFolder[]; /** Since when somebody could have chosen a folder. */ since: string;
  /** `folderId` null: with the data. Only disks that can be asked, and each once. */ disks: readonly { folderId: string | null; path: string | null; freeBytes: number }[];
  /** What was wrong the last time. */ before: ReadonlySet<string>;
}

/** What is wrong now. */
export function findWarnings({ nowMs, folders, since, disks, before }: State): Warning[] {
  const isLate = (at: string): boolean => nowMs - Date.parse(at) > LATE_MS;
  const sinceOf = ({ good, addedAt }: StoredFolder): string => good?.at ?? addedAt;
  const latest = folders.map(sinceOf).sort().at(-1) ?? since;
  const late = isLate(latest) ? [{ id: 'noCopy', kind: 'noCopy' as const, path: null, since: latest }]
    : folders.filter((folder) => isLate(sinceOf(folder))).map((folder) => ({ id: `folderBehind:${folder.id}`, kind: 'folderBehind' as const, path: folder.path, since: sinceOf(folder) }));
  const low = disks.flatMap(({ folderId, path, freeBytes }) => {
    const id = folderId === null ? 'lowSpace' : `lowSpace:${folderId}`;
    return freeBytes < (before.has(id) ? ENOUGH : LOW) ? [{ id, kind: 'lowSpace' as const, path, since: new Date(nowMs).toISOString() }] : [];
  });
  return [...late, ...low];
}
