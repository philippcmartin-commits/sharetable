import { randomBytes } from 'node:crypto';
import { inTransaction, openDatabase } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { keyCheck } from '../accounts/keyCheck.ts';
import { reason } from '../automations/reasons.ts';
import { compareEverything } from '../syncs/looks.ts';
import { OFF_SINCE_RESTORE } from './installation.ts';

interface Settling {
  /** When the copy was made, and now. */ copyFrom: string; at: string;
  /** Whether the key that this folder gets opens what the database has. */ opensSealed(sealed: string): boolean;
}
export interface Settled {
  automations: number; people: number;
  /** Only without the key: what has to be done again. */ lost: { /** With the name of their base. */ secrets: string[]; mailPassword: boolean; /** Whose client secret is gone. */ providers: string[];
    /** Email addresses. */ secondFactors: string[] } | null;
}

/**
 * Makes a database from a copy ready for a place of its own, where the original may still be running beside it: nobody is signed in, no link and no token opens
 * anything, and nothing starts by itself. All or nothing. Brings it to the version of this program first.
 */
export function settleRestored(file: string, { copyFrom, at, opensSealed }: Settling): Settled {
  const db = openDatabase(file);
  try {
    // What is removed is overwritten too: some of it opens something in the original.
    db.exec('PRAGMA secure_delete = ON');
    return inTransaction(db, () => {
      endAccess(db);
      // Whoever opened the original to others didn't say so for this one, and two can't share a port. The authority stays, so devices trust this one too.
      db.exec(`UPDATE network SET door = '{"kind":"off"}'`);
      const automations = Number(db.prepare("UPDATE automations SET state = 'off', state_reason = ? WHERE state = 'on'").run(OFF_SINCE_RESTORE).changes);
      endWork(db, at);
      const sealed = keyCheck(db);
      const lost = sealed !== null && opensSealed(sealed) ? null : forgetSealed(db);
      db.prepare('UPDATE installation SET name = ?, restored_at = ?, copy_from = ?, released_at = NULL').run(randomBytes(8).toString('hex'), at, copyFrom);
      // The folders stay as a setting. What is known of them belongs to the original.
      db.exec(`UPDATE backup_folders SET good_at = NULL, good_bytes = NULL, good_encrypted = NULL, copies = 0, damaged_copies = 0, open_copies = 0, files_missing = 0, tried_at = NULL, problem = NULL,
        problem_since = NULL; DELETE FROM server_warnings`);
      db.prepare("INSERT INTO audit_log (at, action, details) VALUES (?, 'restoreBackup', ?)").run(at, JSON.stringify({ result: 'done', copyFrom, withKey: lost === null }));
      return { automations, people: Number(db.prepare("SELECT count(*) AS count FROM users WHERE status = 'active'").get()?.['count']), lost };
    });
  } finally { db.close(); }
}

/** Links to forms and interfaces are switched off, not removed: whoever may make them can let one that is printed somewhere work again. */
function endAccess(db: Database): void {
  db.exec(`DELETE FROM sessions; DELETE FROM known_devices; DELETE FROM api_tokens; DELETE FROM account_links WHERE used_at IS NULL;
    DELETE FROM sso_starts; DELETE FROM idempotency_keys; UPDATE form_links SET is_on = 0; UPDATE view_links SET is_on = 0;`);
}
/** Whatever was waiting or half done. The original went on with it a moment after the copy, so doing it here would do it twice. */
function endWork(db: Database, at: string): void {
  db.prepare("UPDATE run_steps SET status = 'interrupted', finished_at = ? WHERE status = 'running'").run(at);
  db.prepare("UPDATE runs SET status = 'interrupted', error = ?, finished_at = ? WHERE status IN ('queued', 'running')").run(reason('interrupted'), at);
  db.exec(`DELETE FROM schedules; DELETE FROM events WHERE after IS NOT NULL AND json_extract(cause, '$.via') = 'clock';
    UPDATE events SET after = NULL, link_names = NULL WHERE after IS NOT NULL;
    UPDATE mails SET state = 'skipped', next_try_at = NULL WHERE state = 'waiting'; DELETE FROM exports;`);
  compareEverything(db);
}
/** Without the key nothing of this opens again. Left there, it would only fail later and in places where nobody understands why. */
function forgetSealed(db: Database): NonNullable<Settled['lost']> {
  const secrets = db.prepare('SELECT s.name, b.name AS base FROM secrets s JOIN bases b ON b.id = s.base_id ORDER BY b.name, s.name').all().map((row) => `${String(row['name'])} (${String(row['base'])})`);
  const secondFactors = db.prepare("SELECT email FROM users WHERE totp_secret_encrypted IS NOT NULL AND status <> 'removed' ORDER BY email").all().map((row) => String(row['email']));
  const mailPassword = db.prepare('SELECT 1 FROM mail_server WHERE password_encrypted IS NOT NULL').get() !== undefined;
  const providers = db.prepare("SELECT name FROM sso_providers WHERE secret_encrypted <> '' ORDER BY name").all().map((row) => String(row['name']));
  db.exec(`UPDATE sso_providers SET secret_encrypted = ''; DELETE FROM secrets; DELETE FROM recovery_codes; UPDATE users SET totp_secret_encrypted = NULL, totp_last_step = NULL;
    UPDATE mail_server SET password_encrypted = NULL; DELETE FROM backup_sets; DELETE FROM key_check; DELETE FROM snapshots;
    UPDATE network SET authority = NULL, authority_key_encrypted = NULL, names = NULL;`);
  return { secrets, mailPassword, providers, secondFactors };
}
