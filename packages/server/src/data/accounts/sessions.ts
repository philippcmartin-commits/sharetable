import type { Id, ViewingAs } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

export interface SessionRow {
  id: Id<'session'>; userId: Id<'user'>; createdAt: string; lastUsedAt: string; expiresAt: string;
  confirmedAt: string | null; address: string | null; device: string | null; totpPendingEncrypted: string | null; viewingAs: ViewingAs | null;
  /** null: with a password. */ providerId: Id<'provider'> | null;
}
interface NewSessionRow {
  id: Id<'session'>; userId: Id<'user'>; secretHash: string; createdAt: string; expiresAt: string;
  address: string | null; device: string | null; providerId: Id<'provider'> | null;
}
type Row = Record<string, unknown>;
const text = (value: unknown) => (value === null ? null : String(value));
const toSession = (row: Row): SessionRow => ({
  id: row['id'] as Id<'session'>, userId: row['user_id'] as Id<'user'>,
  createdAt: String(row['created_at']), lastUsedAt: String(row['last_used_at']), expiresAt: String(row['expires_at']),
  confirmedAt: text(row['confirmed_at']), address: text(row['address']), device: text(row['device']), totpPendingEncrypted: text(row['totp_pending_encrypted']),
  viewingAs: row['view_as_plan'] !== null ? JSON.parse(String(row['view_as_plan'])) as ViewingAs
    : row['view_as_user_id'] === null ? null : { userId: row['view_as_user_id'] as Id<'user'>, baseId: row['view_as_base_id'] as Id<'base'> },
  providerId: row['sso_provider_id'] as Id<'provider'> | null,
});

export function sessionsTable(db: Database) {
  const bySecret = db.prepare('SELECT * FROM sessions WHERE secret_hash = ?');
  const byId = db.prepare('SELECT * FROM sessions WHERE id = ?');
  const ofUser = db.prepare('SELECT * FROM sessions WHERE user_id = ? ORDER BY last_used_at DESC, id');
  const add = db.prepare(`INSERT INTO sessions (id, user_id, secret_hash, created_at, last_used_at, expires_at, confirmed_at, address, device, sso_provider_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const touch = db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?');
  const renew = db.prepare('UPDATE sessions SET secret_hash = ? WHERE id = ?');
  const confirm = db.prepare('UPDATE sessions SET confirmed_at = ? WHERE id = ?');
  const setPending = db.prepare('UPDATE sessions SET totp_pending_encrypted = ? WHERE id = ?');
  const viewAs = db.prepare('UPDATE sessions SET view_as_user_id = ?, view_as_base_id = ?, view_as_plan = ? WHERE id = ?');
  const remove = db.prepare('DELETE FROM sessions WHERE id = ?');
  const removeOfUser = db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?');
  const removeOfProvider = db.prepare('DELETE FROM sessions WHERE sso_provider_id = ? AND id <> ?');
  const removeOld = db.prepare('DELETE FROM sessions WHERE expires_at <= ? OR created_at <= ? OR last_used_at <= ?');
  return {
    bySecretHash(hash: string): SessionRow | null { const row = bySecret.get(hash); return row ? toSession(row) : null; },
    byId(id: Id<'session'>): SessionRow | null { const row = byId.get(id); return row ? toSession(row) : null; },
    ofUser: (userId: Id<'user'>): SessionRow[] => ofUser.all(userId).map(toSession),
    /** The password was entered just now, so the session starts confirmed. A provider lets somebody through who signed in there long ago, so there it doesn't. */
    add(s: NewSessionRow): void { add.run(s.id, s.userId, s.secretHash, s.createdAt, s.createdAt, s.expiresAt, s.providerId ? null : s.createdAt, s.address, s.device, s.providerId); },
    touch(id: Id<'session'>, at: string): void { touch.run(at, id); },
    renewSecret(id: Id<'session'>, secretHash: string): void { renew.run(secretHash, id); },
    confirm(id: Id<'session'>, at: string): void { confirm.run(at, id); },
    setPendingTotp(id: Id<'session'>, secretEncrypted: string | null): void { setPending.run(secretEncrypted, id); },
    viewAs(id: Id<'session'>, viewing: ViewingAs | null): void {
      const plan = viewing?.userId === null;
      viewAs.run(viewing?.userId ?? null, plan ? null : viewing?.baseId ?? null, plan ? JSON.stringify(viewing) : null, id);
    },
    remove: (id: Id<'session'>): boolean => Number(remove.run(id).changes) === 1,
    removeOfUser(userId: Id<'user'>, except?: Id<'session'>): void { removeOfUser.run(userId, except ?? ''); },
    removeOfProvider(providerId: Id<'provider'>, except: Id<'session'>): void { removeOfProvider.run(providerId, except); },
    removeOld(now: string, createdBefore: string, usedBefore: string): void { removeOld.run(now, createdBefore, usedBefore); },
  };
}
