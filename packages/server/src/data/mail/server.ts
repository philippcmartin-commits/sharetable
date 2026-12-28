import type { MailEncryption } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** The one mail server as it is stored. The password is encrypted; only `src/mail` can open it. */
export interface StoredMailServer {
  host: string; port: number; encryption: MailEncryption; user: string | null; passwordEncrypted: string | null;
  sender: { address: string; name: string }; allowText: boolean; appAddress: string | null;
  /** When mails were turned on. Nothing from before is sent. */ since: string;
}

export function storedMailServer(db: Database): StoredMailServer | null {
  const row = prepared(db, 'SELECT * FROM mail_server WHERE id = 1').get();
  return row ? {
    host: String(row['host']), port: Number(row['port']), encryption: row['encryption'] as MailEncryption, user: row['user_name'] as string | null, passwordEncrypted: row['password_encrypted'] as string | null,
    sender: { address: String(row['sender_address']), name: String(row['sender_name']) }, allowText: row['allow_text'] === 1, appAddress: row['app_address'] as string | null, since: String(row['since']),
  } : null;
}
/** Call it inside a transaction. */
export function storeMailServer(db: Database, server: StoredMailServer): void {
  prepared(db, 'DELETE FROM mail_server').run();
  prepared(db, `INSERT INTO mail_server (id, host, port, encryption, user_name, password_encrypted, sender_address, sender_name, allow_text, app_address, since) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(server.host, server.port, server.encryption, server.user, server.passwordEncrypted, server.sender.address, server.sender.name, server.allowText ? 1 : 0, server.appAddress, server.since);
}
/** Mails that still wait are given up, so they don't come months later when somebody enters a server again. Call it inside a transaction. */
export function forgetMailServer(db: Database): void {
  prepared(db, 'DELETE FROM mail_server').run();
  prepared(db, "UPDATE mails SET state = 'skipped', next_try_at = NULL WHERE state = 'waiting'").run();
}
