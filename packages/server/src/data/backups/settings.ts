import { randomBytes } from 'node:crypto';
import type { BackupProblem } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export interface StoredSet { id: string; /** Closed with the key of the installation. */ keySealed: string; /** As it lies in every copy. */ keyFile: string }
export interface StoredFolder {
  id: string; path: string; addedAt: string; good: { at: string; bytes: number; encrypted: boolean } | null;
  copies: number; damagedCopies: number; /** Good ones that are not encrypted. */ openCopies: number; filesMissing: number; triedAt: string | null; problem: { reason: BackupProblem; since: string } | null;
}
/** What is known of a folder after a round. */
interface FolderResult {
  good: StoredFolder['good']; /** null: the folder could not be looked at, so what was known stays. */ found: Pick<StoredFolder, 'copies' | 'damagedCopies' | 'openCopies' | 'filesMissing'> | null;
  problem: BackupProblem | null;
}

export function backupSettings(db: Database): { keep: number; hour: number } {
  const row = prepared(db, 'SELECT keep, hour FROM backup_settings WHERE id = 1').get();
  return { keep: Number(row?.['keep']), hour: Number(row?.['hour']) };
}
export function setBackupSettings(db: Database, { keep, hour }: { keep: number; hour: number }): void { prepared(db, 'UPDATE backup_settings SET keep = ?, hour = ? WHERE id = 1').run(keep, hour); }

/** The current one first. */
export const backupSets = (db: Database): (StoredSet & { isCurrent: boolean })[] =>
  prepared(db, 'SELECT id, key_sealed, key_file, is_current FROM backup_sets ORDER BY is_current DESC, made_at DESC').all()
    .map((row) => ({ id: String(row['id']), keySealed: String(row['key_sealed']), keyFile: String(row['key_file']), isCurrent: row['is_current'] === 1 }));
/** null: copies are not encrypted from now on. Call it inside a transaction. */
export function setCurrentSet(db: Database, set: StoredSet | null, at: string): void {
  prepared(db, 'UPDATE backup_sets SET is_current = 0 WHERE is_current = 1').run();
  if (set) prepared(db, 'INSERT INTO backup_sets (id, key_sealed, key_file, made_at, is_current) VALUES (?, ?, ?, ?, 1)').run(set.id, set.keySealed, set.keyFile, at);
}
/** Of passwords from before that no copy needs any more. */
export function forgetSets(db: Database, needed: ReadonlySet<string>): void {
  for (const { id, isCurrent } of backupSets(db)) if (!isCurrent && !needed.has(id)) prepared(db, 'DELETE FROM backup_sets WHERE id = ?').run(id);
}

export const backupFolders = (db: Database): StoredFolder[] => prepared(db, 'SELECT * FROM backup_folders ORDER BY position').all().map((row) => ({
  id: String(row['id']), path: String(row['path']), addedAt: String(row['added_at']), triedAt: row['tried_at'] as string | null,
  good: row['good_at'] === null ? null : { at: String(row['good_at']), bytes: Number(row['good_bytes']), encrypted: row['good_encrypted'] === 1 },
  copies: Number(row['copies']), damagedCopies: Number(row['damaged_copies']), openCopies: Number(row['open_copies']), filesMissing: Number(row['files_missing']),
  problem: row['problem'] === null ? null : { reason: row['problem'] as BackupProblem, since: String(row['problem_since']) },
}));
/** One that stays keeps what is known about it. Call it inside a transaction. */
export function setBackupFolders(db: Database, paths: readonly string[], at: string): void {
  prepared(db, 'DELETE FROM backup_folders WHERE path NOT IN (SELECT value FROM json_each(?))').run(JSON.stringify(paths));
  for (const [position, path] of paths.entries()) {
    prepared(db, 'INSERT INTO backup_folders (id, path, position, added_at) VALUES (?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET position = excluded.position').run(randomBytes(8).toString('hex'), path, position, at);
  }
}
/** A folder that was taken away meanwhile stays away. Call it inside a transaction. */
export function saveFolderResult(db: Database, id: string, { good, found, problem }: FolderResult, at: string): void {
  if (good) prepared(db, 'UPDATE backup_folders SET good_at = ?, good_bytes = ?, good_encrypted = ? WHERE id = ?').run(good.at, good.bytes, good.encrypted ? 1 : 0, id);
  if (found) prepared(db, 'UPDATE backup_folders SET copies = ?, damaged_copies = ?, open_copies = ?, files_missing = ? WHERE id = ?').run(found.copies, found.damagedCopies, found.openCopies, found.filesMissing, id);
  prepared(db, 'UPDATE backup_folders SET tried_at = ?1, problem = ?2, problem_since = CASE WHEN ?2 IS NULL THEN NULL ELSE ifnull(problem_since, ?1) END WHERE id = ?3').run(at, problem, id);
}

/** What a copy without the key would lack. */
export function sealedWithKey(db: Database): { secrets: number; mailPassword: boolean; secondFactors: number } {
  const count = (sql: string): number => Number(prepared(db, sql).get()?.['count']);
  return {
    secrets: count('SELECT count(*) AS count FROM secrets'), mailPassword: count('SELECT count(*) AS count FROM mail_server WHERE password_encrypted IS NOT NULL') > 0,
    secondFactors: count("SELECT count(*) AS count FROM users WHERE totp_secret_encrypted IS NOT NULL AND status <> 'removed'"),
  };
}
