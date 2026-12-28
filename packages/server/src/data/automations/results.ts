import type { Id, RunStep, StepStatus } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { mailsOfRun } from '../mail/stepMails.ts';
import { prepared } from '../memory/statements.ts';
import { toldReason } from './reasons.ts';

/** Inputs and outputs above this many characters of JSON are cut for the history. */
const HISTORY_LENGTH = 10_000;
/** What the history has instead of a long value. */
interface Cut { cut: true; /** Of the whole value as JSON. */ length: number; /** Its first characters. */ start: string }
const isCut = (value: unknown): value is Cut => typeof value === 'object' && value !== null && 'cut' in value && value.cut === true && 'length' in value && 'start' in value;

export interface StepResult {
  runId: Id<'run'>; /** Place in the run, for example "stpA/3/stpB" for the fourth item of a repeating group. */ path: string; stepId: Id<'step'>;
  /** Steps in the order in which they ran. */ position: number; status: StepStatus;
  input: unknown; output: unknown; error?: string; console?: string; startedMs: number; /** null: a script that is running now. */ finishedMs: number | null;
}
/**
 * The output is kept whole until the run is over, because later steps read it, also after a restart. The input is cut at once.
 * A step that writes records calls this inside the transaction of the write.
 */
export function saveStep(db: Database, { runId, path, stepId, position, status, input, output, error, console, startedMs, finishedMs }: StepResult): void {
  const time = (ms: number): string => new Date(ms).toISOString();
  const given = JSON.stringify(input ?? null);
  const short = given.length > HISTORY_LENGTH ? JSON.stringify({ cut: true, length: given.length, start: given.slice(0, HISTORY_LENGTH) } satisfies Cut) : given;
  prepared(db, `INSERT INTO run_steps (run_id, path, step_id, position, status, input, output, error, console, started_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (run_id, path) DO UPDATE SET status = excluded.status, input = excluded.input, output = excluded.output, error = excluded.error, console = excluded.console, finished_at = excluded.finished_at`)
    .run(runId, path, stepId, position, status, short, JSON.stringify(output ?? null), error ?? null, console ?? null, time(startedMs), finishedMs === null ? null : time(finishedMs));
}

/** What a script has written so far, while it runs. */
export const saveConsole = (db: Database, runId: Id<'run'>, path: string, console: string): void => {
  prepared(db, "UPDATE run_steps SET console = ? WHERE run_id = ? AND path = ? AND status = 'running'").run(console, runId, path);
};

/** What a step of a run that goes on came to before the server stopped. Nothing is cut yet, so an output is what the step returned, whatever it looks like. */
export function before(db: Database, runId: Id<'run'>, path: string): { status: StepStatus; output: unknown; error: string | null } | undefined {
  const row = prepared(db, 'SELECT status, output, error FROM run_steps WHERE run_id = ? AND path = ?').get(runId, path);
  return row && { status: row['status'] as StepStatus, output: JSON.parse(String(row['output'])) as unknown, error: row['error'] as string | null };
}

/** What a step returned that is done. undefined: it isn't. "cut": its run is over and the output was too long to keep. */
export function outputOf(db: Database, runId: Id<'run'>, path: string): { output: unknown } | 'cut' | undefined {
  const row = prepared(db, "SELECT output FROM run_steps WHERE run_id = ? AND path = ? AND status = 'succeeded'").get(runId, path);
  if (!row) return undefined;
  const output: unknown = JSON.parse(String(row['output']));
  return isCut(output) ? 'cut' : { output };
}

/** For the end of a run. Tests keep everything, because a test of a single step reads what the steps before it returned. */
export function shortenOutputs(db: Database, runId: Id<'run'>): void {
  prepared(db, `UPDATE run_steps SET output = json_object('cut', json('true'), 'length', length(output), 'start', substr(output, 1, ${HISTORY_LENGTH}))
    WHERE run_id = ? AND length(output) > ${HISTORY_LENGTH}
    AND NOT EXISTS (SELECT 1 FROM runs r JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version WHERE r.id = run_steps.run_id AND v.kind = 'test')`).run(runId);
}
/** Closes a script that was running. true: there was one. */
export const interruptScripts = (db: Database, nowMs: number, runId: Id<'run'>, reason: string): boolean =>
  prepared(db, "UPDATE run_steps SET status = 'interrupted', error = ?, finished_at = ? WHERE run_id = ? AND status = 'running'").run(reason, new Date(nowMs).toISOString(), runId).changes > 0;

/** For the history. Long outputs are cut here too, for tests and for a run that is not over. */
export function stepsOf(db: Database, runId: Id<'run'>): RunStep[] {
  const mails = mailsOfRun(db, runId);
  return prepared(db, `SELECT path, step_id, status, input, error, console, started_at, finished_at, CASE WHEN length(output) > ${HISTORY_LENGTH} AND json_extract(output, '$.cut') IS NOT 1
    THEN json_object('cut', json('true'), 'length', length(output), 'start', substr(output, 1, ${HISTORY_LENGTH})) ELSE output END AS output FROM run_steps WHERE run_id = ? ORDER BY position, path`).all(runId)
    .map((row) => ({
      path: String(row['path']), stepId: row['step_id'] as Id<'step'>, status: row['status'] as StepStatus, input: JSON.parse(String(row['input'])) as unknown, output: JSON.parse(String(row['output'])) as unknown,
      error: row['error'] === null ? null : toldReason(String(row['error'])), console: row['console'] as string | null, startedAt: String(row['started_at']), finishedAt: row['finished_at'] as string | null,
      ...(mails.has(String(row['path'])) ? { mails: mails.get(String(row['path'])) ?? [] } : {}),
    }));
}
