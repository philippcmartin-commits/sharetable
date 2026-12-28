import { z } from 'zod';

/*
 * What lies in a folder with backups (decision 018). It can come from anybody, so everything in it is checked before it is used.
 */
const COPY_NAME = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)Z-[a-f0-9]{8}$/;
/** When a copy was begun, from its name. null: not a name of a copy. */
export function timeOfCopy(name: string): string | null {
  const found = COPY_NAME.exec(name);
  // Without this line `Date.parse` would make a year out of almost anything.
  if (!found) return null;
  const [, day, hour, minute, second] = found;
  const at = `${day}T${hour}:${minute}:${second}.000Z`;
  // 30 February would become a day in March.
  const read = new Date(at);
  return !Number.isNaN(read.getTime()) && read.toISOString() === at ? at : null;
}
/** Of one version of a file: a hash of its place, a random end, and whether it is encrypted. */
export const BACKUP_FILE_NAME = /^[a-f0-9]{64}-[a-f0-9]{8}(\.box)?$/;

const WINDOWS_DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** Where a file may come back to when a copy is restored: only these two folders of the data folder, and only plain names. */
export function isBackupPlace(place: string): boolean {
  if (/^attachments\/([a-f0-9]{2})\/\1[a-f0-9]{62}$/.test(place)) return true;
  const [folder, ...parts] = place.split('/');
  return folder === 'snapshots' && parts.length > 0 && parts.length <= 4
    && parts.every((part) => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/.test(part) && !part.endsWith('.') && !part.endsWith('.part') && !WINDOWS_DEVICE.test(part));
}

const sum = { size: z.int().min(0), sha256: z.string().regex(/^[a-f0-9]{64}$/) };
const fileKey = z.string().regex(/^[A-Za-z0-9_-]{43}$/).nullable();
const installation = z.string().regex(/^[a-f0-9]{16}$/);
const file = z.strictObject({
  /** Where it belongs in the data folder. */ place: z.string().refine(isBackupPlace, 'Not a place for a file'), /** Its name among the files. */ name: z.string().regex(BACKUP_FILE_NAME),
  /** As it lies in the backup, so encrypted if there is a key. */ ...sum, key: fileKey,
  /** The password it was made with, which can be an older one than that of the copy. Only with the key of that set the same bytes can be made again. */ set: installation.nullable(),
  /** It was not what the database says already when it was copied. */ odd: z.literal(true).optional(),
});
export const backupListSchema = z.strictObject({
  format: z.literal(1), installation, copy: z.string().refine((name) => timeOfCopy(name) !== null, 'Not a name of a copy'), /** When the state of the database was taken. */ at: z.iso.datetime(),
  /** Of the database. A program that knows less can't open it. */ version: z.int().min(1),
  database: z.strictObject({ ...sum, key: fileKey }), /** The file with the key. null: not encrypted. */ keyFile: z.strictObject(sum).nullable(),
  files: z.array(file), /** Named by the database, but not in the data folder any more. */ missing: z.int().min(0),
}).refine((all) => new Set(all.files.map(({ place }) => place.toLowerCase())).size === all.files.length, 'Two files for one place')
  .refine(({ database, files, keyFile }) => files.every(({ key, set }) => (key === null) === (keyFile === null) && (set === null) === (key === null)) && (database.key === null) === (keyFile === null), 'Encrypted only in part');
export type BackupList = z.infer<typeof backupListSchema>;
export type BackupListFile = BackupList['files'][number];

const text = z.base64url().max(200);
/** The key of the installation and the key for the lists, closed with a password. The cost has limits, because an enormous one would only fill the memory: at most 256 MB. */
export const backupKeySchema = z.strictObject({
  format: z.literal(1), set: installation, kdf: z.literal('scrypt'), N: z.int().min(2 ** 14).max(2 ** 18).refine((n) => Number.isInteger(Math.log2(n)), 'Not a power of two'), r: z.literal(8), p: z.int().min(1).max(2),
  salt: text, nonce: text, closed: text, /** SHA-256 of all others in this order. It tells a damaged file from a wrong password. */ sum: sum.sha256,
});
