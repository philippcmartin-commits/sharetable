import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** What the person wants with it. */
export type StartKind = 'signIn' | 'invite' | 'tie' | 'confirm';
/** What the provider said, after every check. `authTime` in milliseconds. */
export interface Proven { subject: string; email: string | null; emailVerified: boolean; name: string | null; authTime: number | null }
export interface Start {
  stateHash: string; providerId: Id<'provider'>; providerRevision: number; kind: StartKind; userId: Id<'user'> | null; sessionId: Id<'session'> | null; inviteId: Id<'invite'> | null;
  /** For an invite, as the person wrote it. */ name: string | null; startedAt: string; expiresAt: string;
}
const toStart = (row: Record<string, unknown>): Start & { returnedAt: string | null; proven: Proven | null; problem: string | null } => ({
  stateHash: String(row['state_hash']), providerId: row['provider_id'] as Id<'provider'>, providerRevision: Number(row['provider_revision']), kind: row['kind'] as StartKind,
  userId: row['user_id'] as Id<'user'> | null, sessionId: row['session_id'] as Id<'session'> | null, inviteId: row['invite_id'] as Id<'invite'> | null, name: row['name'] as string | null,
  startedAt: String(row['started_at']), expiresAt: String(row['expires_at']), returnedAt: row['returned_at'] as string | null,
  proven: row['proven'] === null ? null : JSON.parse(String(row['proven'])) as Proven, problem: row['problem'] as string | null,
});
export type Returning = ReturnType<typeof toStart>;

/** People on their way to a provider and back. */
export function ssoStartsTable(db: Database) {
  return {
    add(start: Start & { browserHash: string }): void {
      prepared(db, 'INSERT INTO sso_starts (state_hash, browser_hash, provider_id, provider_revision, kind, user_id, session_id, invite_id, name, started_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(start.stateHash, start.browserHash, start.providerId, start.providerRevision, start.kind, start.userId, start.sessionId, start.inviteId, start.name, start.startedAt, start.expiresAt);
    },
    /** The first return with this state from the browser that began. null: any other one. */
    take(stateHash: string, browserHash: string, at: string): Returning | null {
      const row = prepared(db, 'UPDATE sso_starts SET returned_at = ?3 WHERE state_hash = ?1 AND browser_hash = ?2 AND returned_at IS NULL AND expires_at > ?3 RETURNING *').get(stateHash, browserHash, at);
      return row ? toStart(row) : null;
    },
    settle(stateHash: string, { proven, problem }: { proven: Proven | null; problem: string | null }): void {
      prepared(db, 'UPDATE sso_starts SET proven = ?, problem = ? WHERE state_hash = ?').run(proven && JSON.stringify(proven), problem, stateHash);
    },
    /** Of this browser, and not over. */
    ofBrowser(browserHash: string, at: string): Returning | null { const row = prepared(db, 'SELECT * FROM sso_starts WHERE browser_hash = ? AND expires_at > ?').get(browserHash, at); return row ? toStart(row) : null; },
    /** False: somebody else was faster. */
    remove: (stateHash: string): boolean => Number(prepared(db, 'DELETE FROM sso_starts WHERE state_hash = ?').run(stateHash).changes) === 1,
    removeOld(expiredBefore: string): void { prepared(db, 'DELETE FROM sso_starts WHERE expires_at <= ?').run(expiredBefore); },
  };
}
