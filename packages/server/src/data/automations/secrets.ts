import type { Id, SecretSharing } from '@sharetable/shared';
import { inTransactionWithoutTraces } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { writeShares } from './secretSharing.ts';
import type { SecretId } from './secretSharing.ts';

type BaseId = Id<'base'>;
/** Values are encrypted here. Only `src/automation/secrets.ts` can open them. */
interface NewSecret { id: SecretId; baseId: BaseId; name: string; valueEncrypted: string; sharing: SecretSharing; by: Id<'user'>; at: string }
export interface StoredSecret { id: SecretId; name: string; createdBy: Id<'user'>; createdAt: string; setBy: Id<'user'>; setAt: string; sharedWith: SecretSharing['with'] }

/** By name, without their values. */
export const storedSecrets = (db: Database, baseId: BaseId): StoredSecret[] =>
  prepared(db, 'SELECT id, name, created_by, created_at, set_by, set_at, shared FROM secrets WHERE base_id = ? ORDER BY name').all(baseId).map((row) => ({
    id: row['id'] as SecretId, name: String(row['name']), createdBy: row['created_by'] as Id<'user'>, createdAt: String(row['created_at']), setBy: row['set_by'] as Id<'user'>, setAt: String(row['set_at']),
    sharedWith: row['shared'] as SecretSharing['with'],
  }));
/** Without regard to capitals. */
export const isNameTaken = (db: Database, baseId: BaseId, name: string): boolean => prepared(db, 'SELECT 1 FROM secrets WHERE base_id = ? AND name = ?').get(baseId, name) !== undefined;
export function encryptedSecret(db: Database, baseId: BaseId, name: string): { id: SecretId; valueEncrypted: string } | null {
  const row = prepared(db, 'SELECT id, value_encrypted FROM secrets WHERE base_id = ? AND name = ? COLLATE BINARY').get(baseId, name);
  return row ? { id: row['id'] as SecretId, valueEncrypted: String(row['value_encrypted']) } : null;
}

/** Each change of secrets is a transaction of its own. `check` runs inside, and nothing happens if it throws. */
export function addSecret(db: Database, { id, baseId, name, valueEncrypted, sharing, by, at }: NewSecret, check: () => void): void {
  inTransactionWithoutTraces(db, () => {
    check();
    prepared(db, `INSERT INTO secrets (id, base_id, name, value_encrypted, created_by, created_at, set_by, set_at, shared) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?5, ?6, 'maker')`).run(id, baseId, name, valueEncrypted, by, at);
    writeShares(db, id, sharing);
  });
}
export function setSecret(db: Database, { id, baseId, valueEncrypted, by, at }: Omit<NewSecret, 'name' | 'sharing'>, check: () => void): void {
  inTransactionWithoutTraces(db, () => {
    check();
    prepared(db, 'UPDATE secrets SET value_encrypted = ?, set_by = ?, set_at = ? WHERE id = ? AND base_id = ?').run(valueEncrypted, by, at, id, baseId);
  });
}
export function deleteSecret(db: Database, baseId: BaseId, id: SecretId, check: () => void): void {
  inTransactionWithoutTraces(db, () => { check(); prepared(db, 'DELETE FROM secrets WHERE id = ? AND base_id = ?').run(id, baseId); });
}
export function setSharing(db: Database, id: SecretId, sharing: SecretSharing, check: () => void): void { inTransactionWithoutTraces(db, () => { check(); writeShares(db, id, sharing); }); }
