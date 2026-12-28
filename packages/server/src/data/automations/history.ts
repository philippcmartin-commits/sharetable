import { AppError } from '@sharetable/shared';
import type { AutomationDraft, Cause, Id, QueryOf, RunList, RunStatus, RunSummary, RunView, TriggerData } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { nameOf } from '../memory/names.ts';
import type { Linking } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { missing } from '../structure/request.ts';
import type { RecordStore } from '../records/store.ts';
import { toldReason } from './reasons.ts';
import { stepsOf } from './results.ts';
import { personOf } from './stored.ts';

/** Runs in one page. */
const PAGE = 50;
const RUN = `SELECT r.seq, r.id, r.automation_id, r.version, r.record_id, r.cause, r.depth, r.rerun_of, r.only_step, r.status, r.late, r.error, r.queued_at, r.started_at, r.finished_at, a.name, v.kind
  FROM runs r JOIN automations a ON a.id = r.automation_id JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version`;
/** The exact words of the indexes `runs_failed` and `runs_waiting`. SQLite only uses them if a query repeats them. */
const STATUS = { all: '', failed: "AND r.status IN ('failed', 'stoppedLoop', 'interrupted')", running: "AND r.status IN ('queued', 'running')" } as const;
type Status = keyof typeof STATUS;

/** One page of runs, newest first. Those of automations in the trash are left out until the automation comes back. */
export function listRuns(store: RecordStore, baseId: Id<'base'>, { automationId, status, before }: QueryOf<'listRuns'>): RunList {
  const { db } = store;
  const end = before === undefined ? Number.MAX_SAFE_INTEGER : Number(runIn(db, baseId, before)['seq']);
  const ids = prepared(db, 'SELECT id FROM automations WHERE base_id = ? AND deleted_at IS NULL').all(baseId).map((row) => String(row['id'])).filter((id) => automationId === undefined || id === automationId);
  if (automationId !== undefined && ids.length === 0) throw missing();
  // An index leads to the newest runs of one automation. Reading so few of each is faster than sorting all runs of the base.
  const found = ids.flatMap((id) => prepared(db, `${RUN} WHERE r.automation_id = ? AND r.seq < ? ${STATUS[status satisfies Status]} ORDER BY r.seq DESC LIMIT ${PAGE + 1}`).all(id, end))
    .sort((a, b) => Number(b['seq']) - Number(a['seq']));
  const page = found.slice(0, PAGE);
  return withStage(store, baseId, (stage) => ({ runs: page.map((row) => summaryOf(row, stage)), next: found.length > PAGE ? page.at(-1)?.['id'] as Id<'run'> : null }));
}

/** Everything about one run. It hides nothing (decision 015), so only people who build automations may ask. */
export function readRun(store: RecordStore, baseId: Id<'base'>, id: Id<'run'>): RunView {
  const { db } = store;
  const row = runIn(db, baseId, id);
  const { trigger, definition } = startOf(db, id);
  const cause = JSON.parse(String(row['cause'])) as Cause;
  const by = cause.automation;
  return {
    ...withStage(store, baseId, (stage) => summaryOf(row, stage)), trigger, definition, steps: stepsOf(db, id), startedBy: by ? null : personOf(db, cause.userId),
    causedBy: by ? { ...by, ...causeNow(db, baseId, by) } : null,
    rerunOf: row['rerun_of'] as Id<'run'> | null,
  };
}
/** Through a sync it can be one of another base. That is as good as gone. */
function causeNow(db: Database, baseId: Id<'base'>, { automationId, runId }: { automationId: Id<'automation'>; runId: Id<'run'> }): { name: string; isThere: boolean } {
  const row = prepared(db, 'SELECT name, deleted_at IS NULL AND EXISTS (SELECT 1 FROM runs WHERE id = ?) AS is_there FROM automations WHERE id = ? AND base_id = ?').get(runId, automationId, baseId);
  return { name: String(row?.['name'] ?? ''), isThere: row?.['is_there'] === 1 };
}
/** For "run again", stopping and the audit log. One of another base is as unknown as one that never was. */
export function runIn(db: Database, baseId: Id<'base'>, id: Id<'run'>): Row {
  const row = prepared(db, `${RUN} WHERE r.id = ? AND a.base_id = ? AND a.deleted_at IS NULL`).get(id, baseId);
  if (!row) throw new AppError('notFound', 'This run does not exist, or it was too old to be kept');
  return row;
}
export function startOf(db: Database, id: Id<'run'>): { trigger: TriggerData; definition: AutomationDraft } {
  const row = prepared(db, 'SELECT r.trigger_data, v.definition FROM runs r JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version WHERE r.id = ?').get(id);
  return { trigger: JSON.parse(String(row?.['trigger_data'])) as TriggerData, definition: JSON.parse(String(row?.['definition'])) as AutomationDraft };
}

function withStage<T>(store: RecordStore, baseId: Id<'base'>, work: (stage: Linking | null) => T): T {
  const look = store.lookAtBase(baseId);
  try { return work(look?.stage ?? null); } finally { look?.release(); }
}
function summaryOf(row: Row, stage: Linking | null): RunSummary {
  const record = row['record_id'] === null ? undefined : stage?.find(row['record_id'] as Id<'record'>);
  return {
    id: row['id'] as Id<'run'>, automationId: row['automation_id'] as Id<'automation'>, automationName: String(row['name']), version: Number(row['version']), status: row['status'] as RunStatus,
    isTest: row['kind'] === 'test', onlyStep: row['only_step'] as Id<'step'> | null, late: row['late'] === 1,
    record: record && stage ? { tableId: record.tableId, id: record.id, name: nameOf(stage, record) } : null,
    error: row['error'] === null ? null : toldReason(String(row['error'])), queuedAt: String(row['queued_at']), startedAt: row['started_at'] as string | null, finishedAt: row['finished_at'] as string | null,
  };
}
