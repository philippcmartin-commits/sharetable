import { newId } from '@sharetable/shared';
import type { Cause, Id, RunSettings, TriggerData } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { reason } from './reasons.ts';
import { sentFor } from './sent.ts';

/** What started a run. Stored as text and unique for each automation, so nothing can start it twice. */
export type StartKey = `event:${number}` | `planned:${string}` | `clock:${string}:${Id<'record'>}` | `fault:${string}` | `person:${string}`;
export interface NewRun {
  automationId: Id<'automation'>; version: number; startKey: StartKey; eventSeq?: number; recordId?: Id<'record'>; trigger: TriggerData;
  /** Of what started it. A chain of automations is counted from here. */ cause: Cause;
  /** A schedule that was missed: run late, or only written down. */ missed?: 'runLate' | 'skip';
  /** It couldn't be started, and why. Written down as a failed run, so that nobody waits for it. */ failed?: string;
  rerunOf?: Id<'run'>; /** A test. It counts for no limit. */ test?: { onlyStep: Id<'step'> | null; earlier: Id<'run'> | null };
}
type Queued = { id: Id<'run'>; status: 'queued' | 'failed' | 'stoppedLoop' | 'skippedMissed' };
const MINUTE = 60_000;

/**
 * Adds a run, inside the transaction of whoever calls it. The only way into the table `runs`. null: this has started the automation before,
 * or the automation is paused by now. A chain that is too long is written down and doesn't run (decision 004).
 */
export function enqueue(db: Database, nowMs: number, limits: RunSettings, run: NewRun): Queued | null {
  const depth = run.cause.automation ? run.cause.automation.depth + 1 : 0;
  const isTest = run.test !== undefined;
  if (!isTest && run.recordId !== undefined && isTooOften(db, nowMs, limits, run.automationId, run.recordId)) return null;
  const tooLong = !isTest && depth >= limits.maxChainLength;
  const status = run.missed === 'skip' ? 'skippedMissed' : run.failed !== undefined ? 'failed' : tooLong ? 'stoppedLoop' : 'queued';
  const error = run.failed !== undefined ? run.failed : tooLong ? reason('chain', { depth: String(depth), names: chainOf(db, run) }) : null;
  const at = new Date(nowMs).toISOString();
  const id = newId('run');
  const { changes } = prepared(db, `INSERT INTO runs (id, automation_id, version, start_key, event_seq, record_id, trigger_data, cause, depth, rerun_of, only_step, earlier_run, status, late, error, queued_at, finished_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (automation_id, start_key) DO NOTHING`).run(
    id, run.automationId, run.version, run.startKey, run.eventSeq ?? null, run.recordId ?? null, JSON.stringify(run.trigger), JSON.stringify(run.cause), depth,
    run.rerunOf ?? null, run.test?.onlyStep ?? null, run.test?.earlier ?? null, status, run.missed === 'runLate' ? 1 : 0, error, at, status === 'queued' ? null : at);
  return Number(changes) === 0 ? null : { id, status };
}

/** Pauses the automation when one record starts it too often. Each email and notification that it sent because of the record counts like a start. true: it is paused, now or before. */
function isTooOften(db: Database, nowMs: number, limits: RunSettings, automationId: Id<'automation'>, recordId: Id<'record'>): boolean {
  const since = new Date(nowMs - MINUTE).toISOString();
  const sent = sentFor(db, nowMs, automationId, recordId);
  const count = Number(prepared(db, 'SELECT count(*) AS count FROM runs WHERE automation_id = ? AND record_id = ? AND queued_at > ?').get(automationId, recordId, since)?.['count']);
  if (count + sent < limits.maxRunsPerRecordPerMinute) return prepared(db, "SELECT 1 FROM automations WHERE id = ? AND state = 'pausedLoop'").get(automationId) !== undefined;
  prepared(db, "UPDATE automations SET state = 'pausedLoop', state_reason = ? WHERE id = ? AND state = 'on'")
    .run(sent > 0 ? reason('sentTooMuch', { times: String(count), sent: String(sent) }) : reason('tooOften', { times: String(count) }), automationId);
  return true;
}
/** The names, the first one first. A run that is forgotten by now ends the list. Through a sync the chain can lead into another base, whose names are not for the people of this one. */
function chainOf(db: Database, run: NewRun): string {
  const names: string[] = [];
  const inBase = prepared(db, 'SELECT base_id FROM automations WHERE id = ?').get(run.automationId)?.['base_id'];
  const nameOf = (id: string): string => {
    const found = prepared(db, 'SELECT name, base_id FROM automations WHERE id = ?').get(id);
    // no text
    return !found ? 'a deleted automation' : found['base_id'] === inBase ? String(found['name']) : 'an automation in another base';
  };
  names.unshift(nameOf(run.automationId));
  for (let from = run.cause.automation; from && names.length < 20;) {
    names.unshift(nameOf(from.automationId));
    const row = prepared(db, 'SELECT cause FROM runs WHERE id = ?').get(from.runId);
    from = row ? (JSON.parse(String(row['cause'])) as Cause).automation : undefined;
  }
  return names.join(', ');
}
