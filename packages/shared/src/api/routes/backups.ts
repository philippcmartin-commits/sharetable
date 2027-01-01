import { listFoldersSchema, makeFolderSchema, updateBackupsSchema } from '../backups.ts';
import type { Route } from '../routeTypes.ts';

const guard = { kind: 'permission', permissions: ['settings.manage'], scope: 'installation' } as const;

/** Restoring is not here: that is a command on the computer itself, into an empty folder. */
export const backupRoutes = {
  readBackups: { method: 'GET', path: '/api/v1/backups', summary: 'Where copies of the whole installation go, and how the last ones went', guard },
  updateBackups: { method: 'PATCH', path: '/api/v1/backups', summary: 'Change folders, password, time and number of the daily copies', guard, confirm: true, audit: 'updateBackups', body: updateBackupsSchema },
  listFolders: { method: 'POST', path: '/api/v1/backups/folders', summary: 'The folders in a folder of the computer that Toastable runs on, to choose one for backups. Names only', guard, confirm: true, body: listFoldersSchema },
  makeFolder: { method: 'POST', path: '/api/v1/backups/folders/new', summary: 'Make a folder for backups on the computer that Toastable runs on', guard, confirm: true, audit: 'makeFolder', body: makeFolderSchema },
  takeBackup: { method: 'POST', path: '/api/v1/backups/take', summary: 'Begin a copy into every folder now', guard, audit: 'takeBackup' },
  endRestorePause: { method: 'POST', path: '/api/v1/backups/end-restore-pause', summary: 'After restoring a copy: let automations, emails and backups begin again', guard, confirm: true, audit: 'endRestorePause' },
} satisfies Record<string, Route>;
