import type { AutomationDefinition, Cause, Id, RunStatus, TriggerData } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { savedAlone } from '../../db/together.ts';
import { inLanguage } from '../../language/inLanguage.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { alertOwners } from './alerts.ts';
import { reason } from './reasons.ts';
import { interruptScripts, shortenOutputs } from './results.ts';

/** Runs have nothing to do with the request that sets them off, so its entry in the audit log must not be saved with their changes, and they don't speak its language. */
export const apart = <T>(work: () => T): T => inLanguage('en', () => savedAlone(work));

/** The exact words of the index `runs_waiting`. SQLite only uses it if a query repeats them. */
const WAITING = "status IN ('queued', 'running')";

/** Automations with a run in the queue, the one that has waited longest first. */
export const waitingAutomations = (db: Database): { id: Id<'automation'>; parallelRuns: number }[] =>
  prepared(db, `SELECT r.automation_id, a.parallel_runs, min(r.seq) AS first FROM runs r JOIN automations a ON a.id = r.automation_id
    WHERE r.${WAITING} AND r.status = 'queued' GROUP BY r.automation_id ORDER BY first`).all()
    .map((row) => ({ id: row['automation_id'] as Id<'automation'>, parallelRuns: Number(row['parallel_runs']) }));

interface NextRun { id: Id<'run'>; recordId: Id<'record'> | null }
/** The next one in the queue of this automation. Runs for the records in `busy` wait. */
export function nextRun(db: Database, automationId: Id<'automation'>, busy: readonly Id<'record'>[]): NextRun | null {
  const row = prepared(db, `SELECT id, record_id FROM runs WHERE automation_id = ? AND ${WAITING} AND status = 'queued'
    AND (record_id IS NULL OR record_id NOT IN (SELECT value FROM json_each(?))) ORDER BY seq LIMIT 1`).get(automationId, JSON.stringify(busy));
  return row ? { id: row['id'] as Id<'run'>, recordId: row['record_id'] as Id<'record'> | null } : null;
}

export interface StartedRun {
  id: Id<'run'>; automationId: Id<'automation'>; version: number; baseId: Id<'base'>; definition: AutomationDefinition; trigger: TriggerData;
  /** Of what started it. */ cause: Cause; /** Links of the chain before it. */ depth: number;
  /** Stays the same when the run goes on after a restart. */ startedMs: number;
  /** Some steps can be done already. */ resumed: boolean;
  /** Only this step, with the results of the run `earlier`. */ onlyStep: Id<'step'> | null; earlier: Id<'run'> | null;
  /** The automation is in the trash. */ deleted: boolean;
  isTest: boolean; /** Who published the version, or tests it. null: an account that is gone. */ by: Id<'user'> | null; automationName: string; recordId: Id<'record'> | null;
}
/** Marks a run as running and reads all it needs. */
export function startRun(db: Database, nowMs: number, id: Id<'run'>): StartedRun {
  const before = prepared(db, 'SELECT started_at FROM runs WHERE id = ?').get(id);
  prepared(db, "UPDATE runs SET status = 'running', started_at = coalesce(started_at, ?) WHERE id = ?").run(new Date(nowMs).toISOString(), id);
  const row = prepared(db, `SELECT r.automation_id, r.version, r.trigger_data, r.cause, r.depth, r.started_at, r.only_step, r.earlier_run, r.record_id, a.base_id, a.name, a.deleted_at, v.definition, v.kind, v.created_by
    FROM runs r JOIN automations a ON a.id = r.automation_id JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version WHERE r.id = ?`).get(id);
  if (!row) throw new Error(`Run ${id} is missing`);
  return {
    id, automationId: row['automation_id'] as Id<'automation'>, version: Number(row['version']), baseId: row['base_id'] as Id<'base'>, definition: JSON.parse(String(row['definition'])) as AutomationDefinition,
    trigger: JSON.parse(String(row['trigger_data'])) as TriggerData, cause: JSON.parse(String(row['cause'])) as Cause, depth: Number(row['depth']),
    startedMs: Date.parse(String(row['started_at'])), resumed: before?.['started_at'] != null,
    onlyStep: row['only_step'] as Id<'step'> | null, earlier: row['earlier_run'] as Id<'run'> | null, deleted: row['deleted_at'] !== null,
    isTest: row['kind'] === 'test', by: row['created_by'] as Id<'user'> | null, automationName: String(row['name']), recordId: row['record_id'] as Id<'record'> | null,
  };
}

type Ends = Pick<RecordStore, 'db' | 'nowMs' | 'ownersNow'>;
export interface Ending { status: Extract<RunStatus, 'succeeded' | 'failed' | 'interrupted'>; error: string | null }
/** The one place where a run that was started ends. Nothing reads its long results any more, so they are cut for the history. */
export function endRun(store: Ends, id: Id<'run'>, ending: Ending): void {
  inTransaction(store.db, () => { endIn(store, id, ending); if (ending.status === 'failed') alertOwners(store, id); });
}
function endIn({ db, nowMs }: Ends, id: Id<'run'>, { status, error }: Ending): void {
  prepared(db, 'UPDATE runs SET status = ?, error = ?, finished_at = ? WHERE id = ?').run(status, error, new Date(nowMs).toISOString(), id);
  shortenOutputs(db, id);
}
/** Takes a run out of the queue. false: it is not waiting there. */
export const dropQueued = (db: Database, nowMs: number, id: Id<'run'>, reason: string): boolean =>
  prepared(db, "UPDATE runs SET status = 'interrupted', error = ?, finished_at = ? WHERE id = ? AND status = 'queued'").run(reason, new Date(nowMs).toISOString(), id).changes > 0;

/**
 * After a restart: what was running goes back to its place in the queue and will continue after its last finished step. A run whose script
 * had started is over, because parts of the script may have happened (decision 004).
 */
export function putBackRunning(store: Ends): void {
  const { db, nowMs } = store;
  const halfDone = reason('halfDone');
  inTransaction(db, () => {
    for (const row of prepared(db, `SELECT id FROM runs WHERE ${WAITING} AND status = 'running'`).all()) {
      const id = row['id'] as Id<'run'>;
      if (interruptScripts(db, nowMs, id, halfDone)) {
        endIn(store, id, { status: 'interrupted', error: halfDone });
        // Nobody did this on purpose, and somebody has to look at the records.
        alertOwners(store, id);
      } else prepared(db, "UPDATE runs SET status = 'queued' WHERE id = ?").run(id);
    }
  });
}
