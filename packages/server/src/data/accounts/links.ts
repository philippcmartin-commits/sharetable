import type { Id } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { RoleRef } from '../access/rows.ts';

type LinkKind = 'invite' | 'reset';
export interface LinkRow {
  id: Id<'invite'>; kind: LinkKind; email: string; /** Whose password is set with it, or whose account was set up already. */ userId: Id<'user'> | null; groupIds: Id<'group'>[];
  /** null: made on the server machine, or `bySelf`. */ createdBy: Id<'user'> | null; expiresAt: string; usedAt: string | null;
  /** Asked for on the page to sign in. */ bySelf: boolean;
  /** Where an invite leads, and the role the person gets there. `role` null with an interface: the group has it. */ interfaceId: Id<'interface'> | null; role: RoleRef | null;
}
const toLink = (row: Record<string, unknown>): LinkRow => ({
  id: row['id'] as Id<'invite'>, kind: row['kind'] as LinkKind, email: String(row['email']), userId: (row['user_id'] ?? row['account_id']) as Id<'user'> | null,
  groupIds: JSON.parse(String(row['group_ids'])) as Id<'group'>[], createdBy: row['created_by'] as Id<'user'> | null,
  expiresAt: String(row['expires_at']), usedAt: row['used_at'] as string | null, bySelf: row['by_self'] === 1,
  interfaceId: row['interface_id'] as Id<'interface'> | null, role: row['role'] as RoleRef | null,
});

export function linksTable(db: Database) {
  const bySecret = db.prepare('SELECT * FROM account_links WHERE (secret_hash = ?1 OR mail_secret_hash = ?1) AND kind = ?2');
  const byId = db.prepare('SELECT * FROM account_links WHERE id = ? AND kind = ?');
  const add = db.prepare(`INSERT INTO account_links (id, kind, secret_hash, email, user_id, group_ids, created_by, created_at, expires_at, by_self, interface_id, role, account_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const use = db.prepare('UPDATE account_links SET used_at = ? WHERE id = ? AND used_at IS NULL');
  const openInvites = db.prepare("SELECT * FROM account_links WHERE kind = 'invite' AND used_at IS NULL AND expires_at > ? ORDER BY created_at DESC, id");
  const dropInvite = db.prepare("DELETE FROM account_links WHERE kind = 'invite' AND id = ? AND used_at IS NULL");
  const dropInvites = db.prepare("DELETE FROM account_links WHERE kind = 'invite' AND email = ? AND used_at IS NULL");
  const dropInvitesInto = db.prepare("DELETE FROM account_links WHERE kind = 'invite' AND account_id = ? AND used_at IS NULL");
  const dropResets = db.prepare("DELETE FROM account_links WHERE kind = 'reset' AND user_id = ? AND used_at IS NULL");
  const dropOwnResets = db.prepare("DELETE FROM account_links WHERE kind = 'reset' AND user_id = ? AND by_self = 1 AND used_at IS NULL");
  const setMailSecret = db.prepare('UPDATE account_links SET mail_secret_hash = ? WHERE id = ? AND used_at IS NULL');
  const dropMadeBy = db.prepare('DELETE FROM account_links WHERE created_by = ? AND used_at IS NULL');
  const removeOld = db.prepare('DELETE FROM account_links WHERE expires_at <= ?');
  return {
    bySecretHash(kind: LinkKind, hash: string): LinkRow | null { const row = bySecret.get(hash, kind); return row ? toLink(row) : null; },
    byId(kind: LinkKind, id: string): LinkRow | null { const row = byId.get(id, kind); return row ? toLink(row) : null; },
    add(link: Omit<LinkRow, 'usedAt' | 'interfaceId' | 'role'> & Partial<Pick<LinkRow, 'interfaceId' | 'role'>> & { secretHash: string; createdAt: string }): void {
      add.run(link.id, link.kind, link.secretHash, link.email, link.kind === 'reset' ? link.userId : null, JSON.stringify(link.groupIds), link.createdBy, link.createdAt, link.expiresAt,
        link.bySelf ? 1 : 0, link.interfaceId ?? null, link.role ?? null, link.kind === 'invite' ? link.userId : null);
    },
    /** False if someone else was faster. */
    use: (id: Id<'invite'>, at: string): boolean => Number(use.run(at, id).changes) === 1,
    openInvites: (now: string): LinkRow[] => openInvites.all(now).map(toLink),
    dropInvite: (id: Id<'invite'>): boolean => Number(dropInvite.run(id).changes) === 1,
    dropInvitesFor(email: string): void { dropInvites.run(email); },
    /** Into the account that was set up for somebody. */ dropInvitesInto(userId: Id<'user'>): void { dropInvitesInto.run(userId); },
    dropResetsFor(userId: Id<'user'>): void { dropResets.run(userId); },
    /** Only those that were asked for on the page to sign in. */ dropOwnResetsFor(userId: Id<'user'>): void { dropOwnResets.run(userId); },
    /** What the mail opens the link with. null: nothing any more. */ setMailSecret(id: Id<'invite'>, hash: string | null): void { setMailSecret.run(hash, id); },
    dropMadeBy(userId: Id<'user'>): void { dropMadeBy.run(userId); },
    removeOld(expiredBefore: string): void { removeOld.run(expiredBefore); },
  };
}
