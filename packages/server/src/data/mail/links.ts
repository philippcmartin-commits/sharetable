import { newId } from '@sharetable/shared';
import type { Id, LinkMailKind, LinkMailState } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { restorePause } from '../backups/installation.ts';
import { prepared } from '../memory/statements.ts';
import { storedMailServer } from './server.ts';

/** Whom it is for, or which invite. */
type For = { kind: 'forgotten' | 'passwordChanged'; userId: Id<'user'> } | { kind: 'newPassword'; userId: Id<'user'>; linkId: Id<'invite'> } | { kind: 'invite'; linkId: Id<'invite'> };

/** Mails that `src/accounts` asks for: with a link, or about a password. `src/mail` sends them and works out what they say. */
export function linkMails(db: Database) {
  return {
    /** null: nothing is sent, because no mail server is entered or a restored copy waits. `appAddress`: as an admin entered it, or null. */
    server(): { appAddress: string | null } | null { const server = storedMailServer(db); return server && !restorePause(db) ? { appAddress: server.appAddress } : null; },
    /** Call it inside a transaction. */
    queue(mail: For, at: string): void {
      prepared(db, "INSERT INTO mails (id, user_id, link_id, kind, state, created_at, next_try_at) VALUES (?, ?, ?, ?, 'waiting', ?, ?)")
        .run(newId('mail'), 'userId' in mail ? mail.userId : null, 'linkId' in mail ? mail.linkId : null, mail.kind, at, at);
    },
    /** How the mail with this link went. null: none was asked for. */
    ofLink(linkId: Id<'invite'>): LinkMailState | null {
      const row = prepared(db, 'SELECT state, created_at, ended_at, problem, code FROM mails WHERE link_id = ? ORDER BY seq DESC LIMIT 1').get(linkId);
      return row ? { state: row['state'] as LinkMailState['state'], at: String(row['ended_at'] ?? row['created_at']), problem: row['problem'] as LinkMailState['problem'], code: row['code'] as number | null } : null;
    },
  };
}
/** They go first, and people don't choose whether they get them. */
export const isLinkMail = (kind: string): kind is LinkMailKind => kind === 'invite' || kind === 'newPassword' || kind === 'forgotten' || kind === 'passwordChanged';
