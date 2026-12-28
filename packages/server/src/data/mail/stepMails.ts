import { newId } from '@sharetable/shared';
import type { Block, Id, MailReceiver, StepMail } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { countSending } from '../automations/sent.ts';
import type { Limits, Over } from '../automations/sent.ts';
import { prepared } from '../memory/statements.ts';
import type { StoredReceiver } from './stepReceivers.ts';

/** The same for all receivers. */
export interface StepLetter { /** Stands before the address of the mail server. */ senderName: string; subject: string; body: Block[] }
export interface StepReceivers { to: StoredReceiver[]; cc: StoredReceiver[]; replyTo: StoredReceiver | null }
/** `send`: waits for the mail server now. `test`: only kept, so that whoever tested it can ask for it. `toMe`: they did. */
type Purpose = 'send' | 'test' | 'toMe';
interface NewStepMail extends StepReceivers {
  runId: Id<'run'>; path: string; automationId: Id<'automation'>; baseId: Id<'base'>; by: Id<'user'> | null; purpose: Purpose; letter: StepLetter;
}
/** How long the text of a test is there for "send to me". */
const TEST_HOURS = 24;
const iso = (ms: number): string => new Date(ms).toISOString();

/**
 * Everything in one transaction: it counts, the mails wait, and `alongside` saves the result of the step. So a step that is done again after a crash sends nothing twice.
 * The answer names the limit that it would go beyond, and then nothing was stored. A test counts nothing.
 */
export function queueStepMail(db: Database, nowMs: number, limits: Limits, mail: NewStepMail & { recordId: Id<'record'> | null; byStranger?: boolean }, alongside: () => void = () => {}): Over | null {
  return inTransaction(db, () => {
    const { automationId, recordId, purpose, to, cc, byStranger = false } = mail;
    const over = purpose === 'test' ? null : countSending(db, nowMs, limits, { kind: 'mail', automationId, recordId, count: to.length + cc.length, byStranger });
    if (over) return over;
    store(db, nowMs, mail);
    alongside();
    return null;
  });
}
function store(db: Database, nowMs: number, { runId, path, automationId, baseId, by, purpose, letter, to, cc, replyTo }: NewStepMail): void {
  const [id, at] = [newId('mail'), iso(nowMs)];
  prepared(db, 'INSERT INTO step_mails (id, run_id, path, automation_id, base_id, by_user, receivers, content, purpose, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, runId, path, automationId, baseId, by, JSON.stringify({ to, cc, replyTo } satisfies StepReceivers), JSON.stringify(letter), purpose, at);
  if (purpose === 'test') return;
  const add = prepared(db, "INSERT INTO mails (id, kind, state, created_at, next_try_at, step_mail_id, receiver) VALUES (?, 'step', 'waiting', ?, ?, ?, ?)");
  for (const receiver of [...to, ...cc].keys()) add.run(newId('mail'), at, at, id, receiver);
}

/** The newest test of this step, for whoever asks for it. null: there is none, or it is too old. */
export function testedMail(db: Database, runId: Id<'run'>, path: string): StepLetter | null {
  const row = prepared(db, "SELECT content FROM step_mails WHERE run_id = ? AND path = ? AND purpose = 'test' ORDER BY at DESC LIMIT 1").get(runId, path);
  return row?.['content'] ? JSON.parse(String(row['content'])) as StepLetter : null;
}

/** For the history of a run: who got what, by the path of the step. */
export function mailsOfRun(db: Database, runId: Id<'run'>): Map<string, StepMail[]> {
  const found = new Map<string, StepMail[]>();
  for (const row of prepared(db, `SELECT s.path, s.receivers, s.purpose, m.receiver, m.state, m.problem, coalesce(m.ended_at, m.created_at) AS at FROM step_mails s JOIN mails m ON m.step_mail_id = s.id
    WHERE s.run_id = ? ORDER BY s.at, m.seq`).all(runId)) {
    const { to, cc } = JSON.parse(String(row['receivers'])) as StepReceivers;
    const place = Number(row['receiver']);
    const one = [...to, ...cc][place];
    if (!one) continue;
    const mail: StepMail = {
      ...shownReceiver(one), isCopy: place >= to.length, toMe: row['purpose'] === 'toMe', state: row['state'] as StepMail['state'], at: String(row['at']), problem: row['problem'] as StepMail['problem'],
    };
    found.set(String(row['path']), [...found.get(String(row['path'])) ?? [], mail]);
  }
  return found;
}
export const shownReceiver = (one: StoredReceiver): MailReceiver => ('userId' in one ? { address: null, name: one.name } : { address: one.address, name: null });

/** What nobody waits for any more has no text. The hourly job, and after each mail. */
export function emptyStepMails(db: Database, nowMs: number, id: string | null = null): void {
  prepared(db, `UPDATE step_mails SET content = NULL WHERE content IS NOT NULL AND (?1 IS NULL OR id = ?1) AND (purpose <> 'test' OR at < ?2)
    AND NOT EXISTS (SELECT 1 FROM mails WHERE step_mail_id = step_mails.id AND state = 'waiting')`).run(id, iso(nowMs - TEST_HOURS * 3_600_000));
}
/** Right before the mail server gets the text of this mail. Whatever happens from now on, it is not sent a second time without a clear no. */
export function markHanded(db: Database, nowMs: number, id: Id<'mail'>): void { prepared(db, 'UPDATE mails SET handed_at = ? WHERE id = ?').run(iso(nowMs), id); }
/** The server ended while it was handing over these. Nobody knows whether they arrived. */
export function giveUpHanded(db: Database, nowMs: number): void {
  prepared(db, "UPDATE mails SET state = 'unknown', problem = 'unconfirmed', tries = tries + 1, next_try_at = NULL, ended_at = ? WHERE state = 'waiting' AND handed_at IS NOT NULL").run(iso(nowMs));
}
