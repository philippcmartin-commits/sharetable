import { statfsSync } from 'node:fs';
import type { AwakeState, StatusAnswer } from '@sharetable/shared';
import { requirePermission } from '../accounts/permissions.ts';
import type { Accounts } from '../accounts/index.ts';
import { backupFolders } from '../data/backups/settings.ts';
import { databaseBytes, storedBytes } from '../data/files/storage.ts';
import type { RecordStore } from '../data/records/store.ts';
import type { Handlers } from '../http/server.ts';
import type { Live } from '../live/live.ts';

interface Context { store: Pick<RecordStore, 'db'>; accounts: Accounts; live: Pick<Live, 'connected'>; dataFolder: string; version: string; startedAt: Date; address: () => string; awake: () => AwakeState }

const SYSTEMS: Partial<Record<NodeJS.Platform, StatusAnswer['system']>> = { win32: 'windows', darwin: 'mac', linux: 'linux' };

export function statusHandlers({ store: { db }, accounts, live, dataFolder, version, startedAt, address, awake }: Context): Pick<Handlers, 'readStatus'> {
  return {
    readStatus({ actor, address: from }) {
      requirePermission(accounts, { actor, address: from }, 'settings.manage');
      const connected = live.connected().flatMap(({ userId, windows, since }) => {
        const user = accounts.data.users.byId(userId);
        return user ? [{ user: { id: user.id, name: user.name }, windows, since }] : [];
      });
      return {
        version, startedAt: startedAt.toISOString(), system: SYSTEMS[process.platform] ?? 'other', address: address(), dataFolder, disk: diskOf(dataFolder),
        backups: { folders: backupFolders(db).length, lastGood: lastGoodBackup(db) },
        used: usedBy(db), connected: connected.sort((a, b) => a.user.name.localeCompare(b.user.name)), awake: awake(),
      };
    },
  };
}
export const usedBy = (db: Context['store']['db']): StatusAnswer['used'] => ({ database: databaseBytes(db), files: storedBytes(db) });
export const lastGoodBackup = (db: Context['store']['db']): string | null => backupFolders(db).flatMap(({ good }) => good?.at ?? []).sort().at(-1) ?? null;
export function diskOf(folder: string): StatusAnswer['disk'] {
  try {
    const { bavail, blocks, bsize } = statfsSync(folder);
    return { freeBytes: bavail * bsize, totalBytes: blocks * bsize };
  } catch { return null; }
}
