import type { Id, TieWay } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

export interface Tie { id: Id<'tie'>; providerId: Id<'provider'>; subject: string; userId: Id<'user'>; /** Only to show it. */ email: string | null; via: TieWay; createdAt: string; lastUsedAt: string | null }
const toTie = (row: Record<string, unknown>): Tie => ({
  id: row['id'] as Id<'tie'>, providerId: row['provider_id'] as Id<'provider'>, subject: String(row['subject']), userId: row['user_id'] as Id<'user'>, email: row['email'] as string | null,
  via: row['via'] as TieWay, createdAt: String(row['created_at']), lastUsedAt: row['last_used_at'] as string | null,
});

/** Which account of a provider belongs to whom here. */
export function ssoTiesTable(db: Database) {
  return {
    find(providerId: Id<'provider'>, subject: string): Tie | null { const row = prepared(db, 'SELECT * FROM sso_ties WHERE provider_id = ? AND subject = ?').get(providerId, subject); return row ? toTie(row) : null; },
    ofUser: (userId: Id<'user'>): Tie[] => prepared(db, 'SELECT * FROM sso_ties WHERE user_id = ? ORDER BY created_at, id').all(userId).map(toTie),
    /** People who are not removed, each once. */
    peopleAt: (providerId: Id<'provider'>): number => Number(prepared(db, "SELECT count(DISTINCT t.user_id) AS n FROM sso_ties t JOIN users u ON u.id = t.user_id AND u.status <> 'removed' WHERE t.provider_id = ?").get(providerId)?.['n']),
    add(tie: Omit<Tie, 'lastUsedAt'>): void {
      prepared(db, 'INSERT INTO sso_ties (id, provider_id, subject, user_id, email, via, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(tie.id, tie.providerId, tie.subject, tie.userId, tie.email, tie.via, tie.createdAt);
    },
    used(id: Id<'tie'>, email: string | null, at: string): void { prepared(db, 'UPDATE sso_ties SET email = ?, last_used_at = ? WHERE id = ?').run(email, at, id); },
    remove(id: Id<'tie'>): void { prepared(db, 'DELETE FROM sso_ties WHERE id = ?').run(id); },
    removeAt(providerId: Id<'provider'>): void { prepared(db, 'DELETE FROM sso_ties WHERE provider_id = ?').run(providerId); },
    /** Those that somebody made in this account, and not an admin by an invite or a domain. */
    removeOwnMadeOf(userId: Id<'user'>): void { prepared(db, "DELETE FROM sso_ties WHERE user_id = ? AND via = 'self'").run(userId); },
  };
}
