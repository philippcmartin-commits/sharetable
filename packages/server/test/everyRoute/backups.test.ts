import type { BackupRouteName } from '@toastable/shared';
import { everyRoute, installation } from './matrix.ts';
import type { Case } from './matrix.ts';

/** Without a folder nothing is copied, and only after a restore something waits. Both really happen in test/backup. */
const cases: Record<BackupRouteName, Case> = {
  readBackups: { expected: installation('settings'), request: () => ['/backups'] },
  updateBackups: { alone: true, expected: installation('settings'), request: () => ['/backups', { keep: 10, password: 'Invented words, 17 of them' }] },
  listFolders: { expected: installation('settings'), request: () => ['/backups/folders', { path: null }] },
  // Refused before anything is made on the disk of whoever runs this.
  makeFolder: { alone: true, through: 'invalidValue', expected: installation('settings'), request: () => ['/backups/folders/new', { path: 'nowhere', name: 'Backups' }] },
  takeBackup: { alone: true, through: 'conflict', expected: installation('settings'), request: () => ['/backups/take'] },
  endRestorePause: { alone: true, through: 'conflict', expected: installation('settings'), request: () => ['/backups/end-restore-pause'] },
};
everyRoute(cases);
