import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

export type UserStatus = 'active' | 'suspended' | 'removed';
export interface UserRow {
  id: Id<'user'>; email: string; name: string; /** Empty: there is none, and only a provider lets the person in. */ passwordHash: string; status: UserStatus; createdAt: string;
  totpSecretEncrypted: string | null;
  /** Chosen, and that of the app at the last sign-in. */ language: string | null; languageSeen: string | null;
}
type Row = Record<string, unknown>;
const toUser = (row: Row): UserRow => ({
  id: row['id'] as Id<'user'>, email: String(row['email']), name: String(row['name']), passwordHash: String(row['password_hash']),
  status: row['status'] as UserStatus, createdAt: String(row['created_at']), totpSecretEncrypted: row['totp_secret_encrypted'] as string | null,
  language: row['language'] as string | null, languageSeen: row['language_seen'] as string | null,
});

export function usersTable(db: Database) {
  const byId = db.prepare('SELECT * FROM users WHERE id = ?');
  const byEmail = db.prepare("SELECT * FROM users WHERE email = ? AND status <> 'removed'");
  const removedWith = db.prepare("SELECT 1 FROM users WHERE email = ? AND status = 'removed' LIMIT 1");
  const all = db.prepare("SELECT * FROM users WHERE status <> 'removed' ORDER BY name COLLATE NOCASE, id");
  const any = db.prepare('SELECT 1 FROM users LIMIT 1');
  const add = db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)");
  const rename = db.prepare('UPDATE users SET name = ? WHERE id = ?');
  const setStatus = db.prepare('UPDATE users SET status = ? WHERE id = ?');
  const setPassword = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?');
  const setLanguage = db.prepare('UPDATE users SET language = ? WHERE id = ?');
  const sawLanguage = db.prepare('UPDATE users SET language_seen = ?1 WHERE id = ?2 AND language_seen IS NOT ?1');
  return {
    byId(id: Id<'user'>): UserRow | null { const row = byId.get(id); return row ? toUser(row) : null; },
    /** Not the removed ones: their address is free again. */
    byEmail(email: string): UserRow | null { const row = byEmail.get(email); return row ? toUser(row) : null; },
    /** Somebody with this address was removed. */ wasRemoved: (email: string): boolean => removedWith.get(email) !== undefined,
    list: (): UserRow[] => all.all().map(toUser),
    /** Counts removed people too: an installation that had someone once is not a new one. */
    exist: (): boolean => any.get() !== undefined,
    add(user: { id: Id<'user'>; email: string; name: string; passwordHash: string; createdAt: string }): void {
      add.run(user.id, user.email, user.name, user.passwordHash, user.createdAt);
    },
    rename(id: Id<'user'>, name: string): void { rename.run(name, id); },
    setStatus(id: Id<'user'>, status: UserStatus): void { setStatus.run(status, id); },
    setLanguage(id: Id<'user'>, language: string | null): void { setLanguage.run(language, id); },
    sawLanguage(id: Id<'user'>, language: string): void { sawLanguage.run(language, id); },
    setPassword(id: Id<'user'>, hash: string): void { setPassword.run(hash, id); },
  };
}
