import { z } from 'zod';

import { phrase } from '../language/speech.ts';
/** More places than this are no more safety, only more work each night. */ const BACKUP_FOLDERS_MAX = 5;
/** Short on purpose: whoever finds a stick can try passwords for years, so it is checked like the password of a person too. */ const BACKUP_PASSWORD_MIN = 12;

const folder = z.string().trim().min(1).max(1000).regex(/^\P{Cc}*$/u, phrase('No control characters'));
/**
 * Only what is sent is changed. `folders`: paths on the computer that Toastable runs on, in the order in which they are shown.
 * `password` null: copies are not encrypted any more. With another password, copies from before still open with the one from before.
 */
export const updateBackupsSchema = z.strictObject({
  folders: z.array(folder).max(BACKUP_FOLDERS_MAX).optional(),
  password: z.string().min(BACKUP_PASSWORD_MIN).max(200).regex(/^\P{Cc}*$/u, phrase('No control characters')).nullable().optional(),
  /** How many daily copies stay in each folder. */ keep: z.int().min(2).max(365).optional(),
  /** The full hour at which the daily copy begins, by the clock of the server. One that was missed is made up for. */ hour: z.int().min(0).max(23).optional(),
});
/** Looking for a folder on the computer that Toastable runs on. Only names of folders, never of files. `path` null: its disks. */
export const listFoldersSchema = z.strictObject({ path: folder.nullable() });
export const makeFolderSchema = z.strictObject({ path: folder, name: z.string().trim().min(1).max(120).regex(/^\P{Cc}*$/u, phrase('No control characters')) });
export interface FolderPlace {
  name: string; path: string; /** `home`: that of the account Toastable runs in. */ kind: 'disk' | 'home' | 'folder';
  /** Only of disks and the home folder. */ freeBytes: number | null; /** Its disk is the one with the tables. */ hasData: boolean;
}
export interface FolderList { /** null: the disks. */ path: string | null; above: string | null; folders: FolderPlace[]; hasMore: boolean }
export type BackupsInput = z.infer<typeof updateBackupsSchema>;

/**
 * Why there is no new copy. `folderMissing`: for example a stick that was taken out; it is looked for again every few minutes. `notReadBack`: what was
 * written came back different. `databaseDamaged`: the running database didn't pass its check, so the older copies are the good ones.
 * `noSpaceHere`: not enough space beside the data for the work. `inUse`: another Toastable is writing to the same place.
 */
const BACKUP_PROBLEMS = ['folderMissing', 'insideData', 'notWritable', 'noSpace', 'noSpaceHere', 'inUse', 'notReadBack', 'databaseDamaged', 'stopped', 'failed'] as const;
export type BackupProblem = (typeof BACKUP_PROBLEMS)[number];

export interface BackupFolder {
  path: string;
  /** The newest copy that was tried and found good. null: none yet. */ lastGood: { at: string; /** Of everything that is in it. */ bytes: number; encrypted: boolean } | null;
  /** Good copies that are there, as of the last time. */ copies: number; /** Copies in which something is missing or has changed since they were made. */ damagedCopies: number;
  /** Files of cells that were missing or changed in the data folder itself, so the last good copy doesn't have them as they were. */ filesMissing: number;
  /** null: the last try went well, or there was none. */ problem: { reason: BackupProblem; /** The first time in a row. */ since: string; lastTry: string } | null;
  /** null: it can't be asked now. */ freeBytes: number | null;
  /** Copies lie open on another disk than the data: whoever takes the disk can read everything. Said until there is a password and the last open copy is gone. */ openElsewhere: boolean;
}
/** `noCopy`: no folder has a good copy of the last 3 days, or none was ever chosen. `folderBehind`: this one hasn't, others have. `lowSpace`: less than 5 GB; `path` null: on the disk with the data. */
const SERVER_WARNINGS = ['noCopy', 'folderBehind', 'lowSpace'] as const;
export interface ServerWarning { kind: (typeof SERVER_WARNINGS)[number]; path: string | null; since: string }
/** The same in the inbox of everyone with `settings.manage`. It comes once and goes when the reason is gone. */
export interface InboxWarning extends ServerWarning { id: string; unread: boolean }

export interface BackupsAnswer {
  folders: BackupFolder[]; keep: number; hour: number;
  /** The password itself is stored nowhere. Without it nobody can open the copies, also nobody who runs the server. */ hasPassword: boolean;
  /**
   * Only without a password: what a restored copy would lack, because the key of this installation can't lie beside the data that it protects.
   * Secrets of scripts and the password of the mail server have to be entered again, and people set up their authenticator app again.
   */
  leftOut: { secrets: number; mailPassword: boolean; secondFactors: number } | null;
  /** null: no copy is being made now. */ running: { doneBytes: number; /** null: not known yet. */ totalBytes: number | null } | null;
  warnings: ServerWarning[];
  /** This installation came from a copy, and automations, emails and backups wait for somebody to say that it is the one to go on with. */
  restored: { at: string; copyFrom: string; /** Automations that were on. */ automations: number } | null;
}
