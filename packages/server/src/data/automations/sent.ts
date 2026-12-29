import type { Cause, Id, RunSettings } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';

type Kind = 'mail' | 'notice';
export type Limits = Pick<RunSettings, 'mailsPerAutomationPerHour' | 'mailsPerDay' | 'noticesPerAutomationPerHour'>;
const [MINUTE, HOUR, DAY] = [60_000, 3_600_000, 86_400_000];
const iso = (ms: number): string => new Date(ms).toISOString();

/** The limit that something would go beyond. */
export interface Over { limit: number; per: 'hour' | 'day'; /** Of what strangers set off. */ byStranger?: true }
/** `count`: receivers. */
interface Sending { kind: Kind; automationId: Id<'automation'>; recordId: Id<'record'> | null; count: number; /** Set off by somebody without an account: an answer to a form, or a change with a link. */ byStranger?: boolean }
/** Strangers must not be able to use up what all other automations need, so half of the emails of a day are out of their reach. */
const strangersShare = (mailsPerDay: number): number => Math.ceil(mailsPerDay / 2);
/**
 * Counts what a step is about to send, in the transaction that sends it. The answer names the limit that it would go beyond, and then nothing is counted.
 * The windows move along: any 60 minutes, any 24 hours.
 */
export function countSending(db: Database, nowMs: number, limits: Limits, { kind, automationId, recordId, count, byStranger = false }: Sending): Over | null {
  const ofOne = kind === 'mail' ? limits.mailsPerAutomationPerHour : limits.noticesPerAutomationPerHour;
  const before = Number(prepared(db, 'SELECT coalesce(sum(count), 0) AS count FROM automation_sent WHERE automation_id = ? AND kind = ? AND at > ?').get(automationId, kind, iso(nowMs - HOUR))?.['count']);
  if (before + count > ofOne) return { limit: ofOne, per: 'hour' };
  if (kind === 'mail') {
    const sums = prepared(db, "SELECT coalesce(sum(count), 0) AS count, coalesce(sum(count * by_stranger), 0) AS strangers FROM automation_sent WHERE kind = 'mail' AND at > ?").get(iso(nowMs - DAY));
    const [ofAll, share] = [Number(sums?.['count']), strangersShare(limits.mailsPerDay)];
    if (ofAll + count > limits.mailsPerDay) return { limit: limits.mailsPerDay, per: 'day' };
    if (byStranger && Number(sums?.['strangers']) + count > share) return { limit: share, per: 'day', byStranger: true };
  }
  prepared(db, 'INSERT INTO automation_sent (kind, automation_id, record_id, count, at, by_stranger) VALUES (?, ?, ?, ?, ?, ?)').run(kind, automationId, recordId, count, iso(nowMs), Number(byStranger));
  return null;
}
/**
 * Whether it began with somebody without an account: an answer to a form, or a change with a link. Whatever an automation or a sync does because of one says so
 * itself. Older changes don't: for them the runs are asked, as long as they are kept.
 */
export function isByStranger(db: Database, cause: Cause): boolean {
  let now: Cause | null = cause;
  for (let links = 0; now && links < 100; links += 1) {
    if (now.byStranger || (now.via === 'form' && now.userId === null)) return true;
    const row: Row | undefined = now.automation && prepared(db, 'SELECT cause FROM runs WHERE id = ?').get(now.automation.runId);
    now = row ? JSON.parse(String(row['cause'])) as Cause : null;
  }
  return false;
}
/** Of one automation because of one record within the last minute. For the protection against loops. */
export const sentFor = (db: Database, nowMs: number, automationId: Id<'automation'>, recordId: Id<'record'>): number =>
  Number(prepared(db, 'SELECT coalesce(sum(count), 0) AS count FROM automation_sent WHERE automation_id = ? AND record_id = ? AND at > ?').get(automationId, recordId, iso(nowMs - MINUTE))?.['count']);
/** The hourly job. A clock that ran ahead must not count against anybody for days either. */
export function forgetSent(db: Database, nowMs: number): void {
  prepared(db, 'DELETE FROM automation_sent WHERE at < ? OR at > ?').run(iso(nowMs - DAY), iso(nowMs + HOUR));
}
