import { newId } from '@sharetable/shared';
import type { Id, LinkMailKind, MailLogEntry, MailLogPage, MailProblem } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { nextAtHour } from '../../time/zones.ts';
import { prepared } from '../memory/statements.ts';
import { DAILY_HOUR } from '../notifications/choices.ts';
import { mendTimes } from './clock.ts';
import { isLinkMail } from './links.ts';
import { emptyStepMails, giveUpHanded } from './stepMails.ts';
import type { StepLetter, StepReceivers } from './stepMails.ts';

type UserId = Id<'user'>;
const MINUTE = 60_000;
/** So long the first news about a record waits for others. */
const AT_ONCE_MS = 5 * MINUTE;
/** With news about more records than this at once, one mail has them all. Otherwise a change of 500 records would be 500 mails. */
export const MAILS_AT_ONCE = 5;
/** Pauses after each failure. After the last one a mail is given up: about 17 hours after the first try. */
export const RETRY_MINUTES = [1, 5, 15, 60, 240, 720] as const;
/** A link for a new password lives for an hour. Hours later nobody waits for it any more. */
const FEWER_TRIES: Partial<Record<WaitingMail['kind'], number>> = { newPassword: 3, forgotten: 3 };
const LOG_PAGE = 100;
const LOG_DAYS = 30;
const iso = (ms: number): string => new Date(ms).toISOString();

/** Turns notifications that have waited long enough into waiting mails. What is in a mail is only marked here; what it says is worked out when it is sent. */
export function collectMails(db: Database, { nowMs, serverZone }: { nowMs: number; serverZone: string }): void {
  inTransaction(db, () => {
    mendTimes(db, nowMs, serverZone);
    giveUpHanded(db, nowMs);
    // From the people to their news, so that everything old and unread of everybody isn't looked at every time. A time after now is from a clock that ran ahead.
    const due = prepared(db, `SELECT n.user_id, n.record_id FROM mail_choices m CROSS JOIN mail_server s CROSS JOIN notifications n ON n.user_id = m.user_id
      WHERE m.choice = 'atOnce' AND n.mail_id IS NULL AND n.read_at IS NULL AND n.at >= max(m.since, s.since) GROUP BY n.user_id, n.record_id HAVING min(n.at) <= ?1 OR min(n.at) > ?2`).all(iso(nowMs - AT_ONCE_MS), iso(nowMs));
    const take = `UPDATE notifications SET mail_id = ?1 WHERE user_id = ?2 AND mail_id IS NULL AND read_at IS NULL
      AND at >= (SELECT max(m.since, s.since) FROM mail_choices m, mail_server s WHERE m.user_id = ?2)`;
    for (const [user, rows] of Map.groupBy(due, (row) => row['user_id'] as UserId)) {
      if (rows.length > MAILS_AT_ONCE) prepared(db, take).run(addMail(db, user, 'atOnce', nowMs), user);
      else for (const row of rows) prepared(db, `${take} AND record_id = ?3`).run(addMail(db, user, 'atOnce', nowMs), user, row['record_id'] ?? null);
    }

    // Everything that automations have told somebody goes into one mail.
    for (const row of prepared(db, `SELECT r.user_id FROM mail_choices m CROSS JOIN mail_server s CROSS JOIN automation_message_readers r ON r.user_id = m.user_id
      WHERE m.choice = 'atOnce' AND r.mail_id IS NULL AND r.read_at IS NULL AND r.at >= max(m.since, s.since) GROUP BY r.user_id HAVING min(r.at) <= ?1 OR min(r.at) > ?2`).all(iso(nowMs - AT_ONCE_MS), iso(nowMs))) {
      const userId = row['user_id'] as UserId;
      prepared(db, TAKE_MESSAGES).run(addMail(db, userId, 'atOnce', nowMs), userId);
    }

    // Whatever they have chosen, at once: it is rare, and a day later it can be too late.
    for (const row of prepared(db, `SELECT DISTINCT w.user_id FROM server_warnings w JOIN mail_choices m ON m.user_id = w.user_id CROSS JOIN mail_server s
      WHERE m.choice <> 'off' AND w.mail_id IS NULL AND w.read_at IS NULL`).all()) {
      const userId = row['user_id'] as UserId;
      prepared(db, 'UPDATE server_warnings SET mail_id = ? WHERE user_id = ? AND mail_id IS NULL AND read_at IS NULL').run(addMail(db, userId, 'atOnce', nowMs), userId);
    }

    for (const row of prepared(db, "SELECT user_id, time_zone FROM mail_choices WHERE choice = 'daily' AND next_daily_at <= ?").all(iso(nowMs))) {
      const userId = row['user_id'] as UserId;
      const id = addMail(db, userId, 'daily', nowMs);
      if (Number(prepared(db, take).run(id, userId).changes) + Number(prepared(db, TAKE_MESSAGES).run(id, userId).changes) === 0) prepared(db, 'DELETE FROM mails WHERE id = ?').run(id);
      prepared(db, 'UPDATE mail_choices SET next_daily_at = ? WHERE user_id = ?').run(iso(nextAtHour(nowMs, DAILY_HOUR, String(row['time_zone'] ?? serverZone))), userId);
    }
  });
}
const TAKE_MESSAGES = `UPDATE automation_message_readers SET mail_id = ?1 WHERE user_id = ?2 AND mail_id IS NULL AND read_at IS NULL
  AND at >= (SELECT max(m.since, s.since) FROM mail_choices m, mail_server s WHERE m.user_id = ?2)`;
function addMail(db: Database, userId: UserId, kind: 'atOnce' | 'daily', nowMs: number): Id<'mail'> {
  const id = newId('mail');
  prepared(db, "INSERT INTO mails (id, user_id, kind, state, created_at, next_try_at) VALUES (?, ?, ?, 'waiting', ?, ?)").run(id, userId, kind, iso(nowMs), iso(nowMs));
  return id;
}

interface Waiting { id: Id<'mail'>; tries: number; createdAt: string }
export interface NewsMail extends Waiting { kind: 'atOnce' | 'daily'; userId: UserId; /** null: the person doesn't get mails any more. */ to: { address: string; name: string } | null }
/** Whom it goes to is worked out with what it says. */
export interface LinkMail extends Waiting { kind: LinkMailKind; /** null: an invite. */ userId: UserId | null; linkId: Id<'invite'> | null }
/** Of an automation. `receiver`: its place among those of `to` and `cc`. */
export interface AutomationMail extends Waiting {
  kind: 'step'; stepMailId: Id<'mail'>; receiver: number; turn: Id<'automation'>; receivers: StepReceivers; letter: StepLetter;
  /** Whoever published the automation, and in which base. null: somebody asked for a test of their own. */ by: Id<'user'> | null; baseId: Id<'base'>;
}
export type WaitingMail = NewsMail | LinkMail | AutomationMail;
/** Mails with a link first. `served`: people and automations that had their turn. The rest of theirs waits until the others had some too. */
export function nextMail(db: Database, nowMs: number, served: ReadonlySet<string>): WaitingMail | null {
  const row = prepared(db, `SELECT m.id, m.user_id, m.link_id, m.kind, m.kind NOT IN ('atOnce', 'daily', 'step') AS first, m.tries, m.created_at, u.email, u.name, m.step_mail_id, m.receiver,
      s.automation_id, s.base_id, iif(s.purpose = 'toMe', NULL, s.by_user) AS by_user, s.receivers, s.content,
    u.status = 'active' AND ifnull(c.choice, 'off') <> 'off' AS wanted
    FROM mails m LEFT JOIN users u ON u.id = m.user_id LEFT JOIN mail_choices c ON c.user_id = m.user_id LEFT JOIN step_mails s ON s.id = m.step_mail_id
    WHERE m.state = 'waiting' AND m.next_try_at <= ? AND (first OR ifnull(m.user_id, s.automation_id) NOT IN (SELECT value FROM json_each(?))) ORDER BY first DESC, m.next_try_at, m.seq LIMIT 1`).get(iso(nowMs), JSON.stringify([...served]));
  if (!row) return null;
  const [kind, waiting] = [String(row['kind']), { id: row['id'] as Id<'mail'>, tries: Number(row['tries']), createdAt: String(row['created_at']) }];
  if (isLinkMail(kind)) return { ...waiting, kind, userId: row['user_id'] as UserId | null, linkId: row['link_id'] as Id<'invite'> | null };
  if (kind === 'step') {
    return {
      ...waiting, kind, stepMailId: row['step_mail_id'] as Id<'mail'>, by: row['by_user'] as Id<'user'> | null, baseId: row['base_id'] as Id<'base'>, receiver: Number(row['receiver']), turn: row['automation_id'] as Id<'automation'>,
      receivers: JSON.parse(String(row['receivers'])) as StepReceivers, letter: JSON.parse(String(row['content'])) as StepLetter,
    };
  }
  return { ...waiting, kind: kind as NewsMail['kind'], userId: row['user_id'] as UserId, to: row['wanted'] === 1 ? { address: String(row['email']), name: String(row['name']) } : null };
}

/** `unknown`: the mail server got it but never said whether it keeps it. */
export type MailResult = { state: 'sent' | 'skipped' | 'unknown' } | { state: 'refused'; problem: MailProblem; code: number | null; /** Trying again would not help. */ isFinal: boolean };
/** Only for mails that are still waiting: meanwhile an admin can have turned mails off. */
export function saveResult(db: Database, mail: Pick<WaitingMail, 'id' | 'tries' | 'kind'> & { stepMailId?: Id<'mail'> }, result: MailResult, nowMs: number): void {
  const save = (state: string, tries: number, problem: string | null, code: number | null, next: string | null): void => {
    inTransaction(db, () => {
      prepared(db, `UPDATE mails SET state = ?1, tries = ?2, problem = ?3, code = ?4, next_try_at = ?5, ended_at = iif(?1 = 'waiting', NULL, ?6), handed_at = NULL
        WHERE id = ?7 AND state = 'waiting'`).run(state, tries, problem, code, next, iso(nowMs), mail.id);
      if (mail.stepMailId) emptyStepMails(db, nowMs, mail.stepMailId);
    });
  };
  // Sending it again could bring somebody the same mail many times.
  if (result.state === 'unknown') { save('unknown', mail.tries + 1, 'unconfirmed', null, null); return; }
  if (result.state !== 'refused') { save(result.state, mail.tries + (result.state === 'sent' ? 1 : 0), null, null, null); return; }
  const pause = result.isFinal || mail.tries >= (FEWER_TRIES[mail.kind] ?? Infinity) ? undefined : RETRY_MINUTES[mail.tries];
  save(pause === undefined ? 'failed' : 'waiting', mail.tries + 1, result.problem, result.code, pause === undefined ? null : iso(nowMs + pause * MINUTE));
}
/** A test is sent while somebody waits for the answer, so it never waits itself. */
export function logTest(db: Database, userId: UserId, { problem, code }: { problem: MailProblem | null; code: number | null }, nowMs: number): void {
  const insert = "INSERT INTO mails (id, user_id, kind, state, tries, problem, code, created_at, ended_at) VALUES (?1, ?2, 'test', ?3, 1, ?4, ?5, ?6, ?6)";
  inTransaction(db, () => prepared(db, insert).run(newId('mail'), userId, problem === 'unconfirmed' ? 'unknown' : problem ? 'failed' : 'sent', problem, code, iso(nowMs)));
}

/** Newest first. */
export function mailLog(db: Database, before?: string): MailLogPage {
  const rows = prepared(db, `SELECT m.id, m.created_at, m.kind, m.user_id, u.name, m.state, m.tries, m.problem, m.code, m.next_try_at, b.id AS by_id, b.name AS by_name
    FROM mails m LEFT JOIN users u ON u.id = m.user_id LEFT JOIN step_mails s ON s.id = m.step_mail_id LEFT JOIN users b ON b.id = s.by_user
    WHERE ?1 IS NULL OR m.seq < (SELECT seq FROM mails WHERE id = ?1) ORDER BY m.seq DESC LIMIT ?2`).all(before ?? null, LOG_PAGE + 1);
  const entries = rows.slice(0, LOG_PAGE).map((row): MailLogEntry => ({
    id: row['id'] as Id<'mail'>, at: String(row['created_at']), kind: row['kind'] as MailLogEntry['kind'], to: row['user_id'] === null ? null : { id: row['user_id'] as UserId, name: String(row['name']) },
    by: row['by_id'] === null ? null : { id: row['by_id'] as UserId, name: String(row['by_name']) },
    state: row['state'] as MailLogEntry['state'], tries: Number(row['tries']), problem: row['problem'] as MailProblem | null, code: row['code'] as number | null, nextTryAt: row['next_try_at'] as string | null,
  }));
  return { entries, next: rows.length > LOG_PAGE ? entries.at(-1)?.id ?? null : null };
}
/** The hourly job. */
export function removeOldMails(db: Database, nowMs: number): void {
  inTransaction(db, () => {
    prepared(db, "DELETE FROM mails WHERE state <> 'waiting' AND created_at < ?").run(iso(nowMs - LOG_DAYS * 86_400_000));
    emptyStepMails(db, nowMs);
  });
}
