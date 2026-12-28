import type { ChosenTable, Id, TokenReach } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { CHOSEN_TABLES, chosenTables } from './chosenTables.ts';
import type { StoredChoice } from './chosenTables.ts';

interface TokenRow extends Required<TokenReach> {
  id: Id<'token'>; userId: Id<'user'>; name: string; baseIds: Id<'base'>[]; tables: StoredChoice[];
  createdAt: string; expiresAt: string | null; lastUsedAt: string | null;
}
/** What can be changed later. The secret can't. */
export interface TokenContent extends Required<TokenReach> { name: string; expiresAt: string | null }

export function tokensTable(db: Database) {
  const bySecret = db.prepare('SELECT * FROM api_tokens WHERE secret_hash = ?');
  const byId = db.prepare('SELECT * FROM api_tokens WHERE id = ?');
  const ofUser = db.prepare('SELECT * FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC, id');
  // Bases in the trash are left out, so a token does nothing there until they are restored.
  const bases = db.prepare('SELECT t.base_id FROM api_token_bases t JOIN bases b ON b.id = t.base_id AND b.deleted_at IS NULL WHERE t.token_id = ? ORDER BY t.base_id');
  const tables = db.prepare(CHOSEN_TABLES);
  const base = db.prepare('SELECT name FROM bases WHERE id = ? AND deleted_at IS NULL');
  const baseOf = db.prepare('SELECT t.base_id FROM tables t JOIN bases b ON b.id = t.base_id AND b.deleted_at IS NULL WHERE t.id = ? AND t.deleted_at IS NULL');
  const add = db.prepare('INSERT INTO api_tokens (id, user_id, name, secret_hash, can_write, can_write_scripts, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const change = db.prepare('UPDATE api_tokens SET name = ?, can_write = ?, can_write_scripts = ?, expires_at = ? WHERE id = ?');
  const addBase = db.prepare('INSERT INTO api_token_bases (token_id, base_id) VALUES (?, ?)');
  const addTable = db.prepare('INSERT INTO api_token_tables (token_id, table_id, rights) VALUES (?, ?, ?)');
  const removeBases = db.prepare('DELETE FROM api_token_bases WHERE token_id = ?');
  const removeTables = db.prepare('DELETE FROM api_token_tables WHERE token_id = ?');
  const name = db.prepare('SELECT name FROM api_tokens WHERE id = ?');
  const touch = db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM api_tokens WHERE id = ? AND user_id = ?');
  const removeOfUser = db.prepare('DELETE FROM api_tokens WHERE user_id = ?');
  const toToken = (row: Record<string, unknown>): TokenRow => ({
    id: row['id'] as Id<'token'>, userId: row['user_id'] as Id<'user'>, name: String(row['name']), canWrite: row['can_write'] === 1, canWriteScripts: row['can_write_scripts'] === 1,
    baseIds: bases.all(String(row['id'])).map((one) => one['base_id'] as Id<'base'>), tables: chosenTables(tables.all(String(row['id']))),
    createdAt: String(row['created_at']), expiresAt: row['expires_at'] as string | null, lastUsedAt: row['last_used_at'] as string | null,
  });
  const found = (row: Record<string, unknown> | undefined): TokenRow | null => (row ? toToken(row) : null);
  const addReach = (id: Id<'token'>, reach: { baseIds: readonly Id<'base'>[]; tables: readonly ChosenTable[] }): void => {
    for (const baseId of reach.baseIds) addBase.run(id, baseId);
    for (const { tableId, rights } of reach.tables) addTable.run(id, tableId, JSON.stringify(rights));
  };
  return {
    bySecretHash: (hash: string): TokenRow | null => found(bySecret.get(hash)),
    byId: (id: Id<'token'>): TokenRow | null => found(byId.get(id)),
    ofUser: (userId: Id<'user'>): TokenRow[] => ofUser.all(userId).map(toToken),
    baseExists: (id: Id<'base'>): boolean => base.get(id) !== undefined,
    baseName(id: Id<'base'>): string | null { const row = base.get(id); return row ? String(row['name']) : null; },
    /** null: there is no such table, or it is in the trash. */ baseOf: (id: Id<'table'>): Id<'base'> | null => (baseOf.get(id)?.['base_id'] as Id<'base'> | undefined) ?? null,
    add(token: TokenContent & { id: Id<'token'>; userId: Id<'user'>; createdAt: string; secretHash: string }): void {
      add.run(token.id, token.userId, token.name, token.secretHash, token.canWrite ? 1 : 0, token.canWriteScripts ? 1 : 0, token.createdAt, token.expiresAt);
      addReach(token.id, token);
    },
    /** Everything at once: what `content` doesn't name is gone, also what waits in the trash. */
    change(id: Id<'token'>, content: TokenContent): void {
      change.run(content.name, content.canWrite ? 1 : 0, content.canWriteScripts ? 1 : 0, content.expiresAt, id);
      removeBases.run(id);
      removeTables.run(id);
      addReach(id, content);
    },
    /** null: it is gone. */ nameOf(id: Id<'token'>): string | null { const row = name.get(id); return row ? String(row['name']) : null; },
    touch(id: Id<'token'>, at: string): void { touch.run(at, id); },
    /** False if it does not exist or belongs to someone else. */
    remove: (id: Id<'token'>, userId: Id<'user'>): boolean => Number(remove.run(id, userId).changes) === 1,
    removeOfUser(userId: Id<'user'>): void { removeOfUser.run(userId); },
  };
}
