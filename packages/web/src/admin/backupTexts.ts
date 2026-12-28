import { list, t, tCount } from '@sharetable/shared';
import type { BackupProblem, BackupsAnswer } from '@sharetable/shared';

export const PROBLEMS: Record<BackupProblem, string> = {
  folderMissing: t('The folder can’t be found. If it is on a stick or a network drive, connect it. ShareTable looks again every few minutes.'),
  insideData: t('This path leads into the folder with the data or the program now, for example because a link was changed. Choose another folder.'),
  notWritable: t('ShareTable may not write into this folder.'),
  noSpace: t('There is not enough space on this disk.'),
  noSpaceHere: t('There is not enough space beside the data to prepare the backup.'),
  inUse: t('Another ShareTable is writing into this folder at the moment.'),
  notReadBack: t('What was written came back different. This disk may be failing, so use another one.'),
  databaseDamaged: t('The database that is in use didn’t pass its check. Keep the older backups. They are the good ones.'),
  stopped: t('It was stopped before it was finished.'),
  failed: t('It didn’t work. The file logs/server.log in the data folder says why.'),
};

/** Files of cells that were not in the data folder any more, or not as they were. */
export const missingText = (count: number): string =>
  tCount(count, 'One file of a cell was missing or changed in the data folder, so the last backup doesn’t have it.',
    '{count} files of cells were missing or changed in the data folder, so the last backup doesn’t have them.');
/** What does nothing until somebody decides. */
export const waitingText = (automations: number): string => (automations === 0 ? t('Emails and backups') : tCount(automations, '{count} automation, emails and backups', '{count} automations, emails and backups'));

/** What would be missing after restoring a backup without a password. null: nothing. */
export function leftOutText(leftOut: BackupsAnswer['leftOut']): string | null {
  if (!leftOut) return null;
  const parts = [
    ...(leftOut.secrets > 0 ? [tCount(leftOut.secrets, '{count} secret of scripts', '{count} secrets of scripts')] : []),
    ...(leftOut.mailPassword ? [t('the password of the mail server')] : []),
    ...(leftOut.secondFactors > 0 ? [tCount(leftOut.secondFactors, '{count} authenticator app', '{count} authenticator apps')] : []),
  ];
  return parts.length === 0 ? null : t('Without a password, backups don’t contain {things}. After restoring one, these have to be set up again.', { things: list(parts) });
}

export const hourText = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;
/** The bounds are those of the server. null: this can't be sent. */
export function keepOf(text: string): number | null {
  const keep = Number(text);
  return Number.isInteger(keep) && keep >= 2 && keep <= 365 ? keep : null;
}
/** What is wrong with a new password for backups, or null. The server has the last word. */
export function passwordProblem(password: string, again: string): string | null {
  if (password.length < 12) return t('Use at least 12 characters.');
  return password === again ? null : t('The two passwords are not the same.');
}
