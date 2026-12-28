import { AppError, EMPTY_DRAFT, newId, readDraft } from '@sharetable/shared';
import type { AutomationDraft, AutomationSummary, AutomationView, BodyOf, DraftStep, Id, RunStatus, Step } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { saidNow } from '../../language/said.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { place } from '../structure/order.ts';
import { missing, nextPosition } from '../structure/request.ts';
import { problemsOf } from './checks.ts';
import { needMailRight } from './mailSteps.ts';
import { reachOf, wholeBase } from './reach.ts';
import { toldReason } from './reasons.ts';
import { changedScripts, needScriptRight } from './scripts.ts';
import { allowChanged, lockedScripts, needSecrets, secretSight, usableSecrets, usesIn } from './secretUses.ts';
import { personOf, storedAutomation, storedAutomations } from './stored.ts';
import type { StoredAutomation } from './stored.ts';

/** One person who builds automations, in one base. That they may do so has been checked by the route. */
export interface Building { store: RecordStore; gate: Gate; baseId: Id<'base'>; /** Has `script.edit` in this base. */ writesScripts: boolean; /** Has `mail.send` in this base. */ sendsMail: boolean }

function schemaFor({ store, baseId }: Pick<Building, 'store' | 'baseId'>): BaseSchema {
  const schema = store.memory.schema(baseId);
  if (!schema) throw missing();
  return schema;
}
/** Of the draft of this automation, for this person. */
export const problemsFor = (building: Building, id: Id<'automation'>, draft: AutomationDraft): ReturnType<typeof problemsOf> => {
  const { store: { db }, gate } = building;
  const schema = schemaFor(building);
  return problemsOf(draft, { db, schema, reach: reachOf(gate, schema), secrets: secretSight(db, id, null, usableSecrets(building)) });
};

export function listAutomations(building: Building): AutomationSummary[] {
  const schema = schemaFor(building);
  return storedAutomations(building.store.db, building.baseId).map((stored) => summaryOf(building.store.db, schema, stored));
}
export function readAutomation(building: Building, id: Id<'automation'>): AutomationView {
  const { store: { db }, baseId } = building;
  const stored = storedAutomation(db, baseId, id);
  const { draft, revision, changedBy, parallelRuns, live } = stored;
  return {
    ...summaryOf(db, schemaFor(building), stored), revision, changedBy: personOf(db, changedBy), parallelRuns, draft, problems: problemsFor(building, id, draft).map(saidNow), live: live?.definition ?? null,
    lockedScripts: lockedScripts(building, id, draft),
  };
}

function summaryOf(db: Database, schema: BaseSchema, { id, name, description, section, state, stateReason, draft, live }: StoredAutomation): AutomationSummary {
  const last = prepared(db, `SELECT r.id, r.status, r.queued_at FROM runs r JOIN automation_versions v ON v.automation_id = r.automation_id AND v.version = r.version
    WHERE r.automation_id = ? AND v.kind = 'published' ORDER BY r.seq DESC LIMIT 1`).get(id);
  const next = state === 'on' ? prepared(db, 'SELECT next_at FROM schedules WHERE automation_id = ?').get(id)?.['next_at'] : null;
  return {
    id, name, description, section, state, stateReason: toldReason(stateReason), trigger: draft.trigger.type, tables: tablesOf(draft, live?.definition), steps: kindsOf(draft.steps), liveVersion: live?.version ?? null,
    hasChanges: !live || !isSame(draft, live.definition), liveProblems: live ? problemsOf(live.definition, { db, schema, reach: wholeBase(schema), secrets: secretSight(db, id, live.version, NOBODYS) }).length : 0,
    lastRun: last ? { id: last['id'] as Id<'run'>, status: last['status'] as RunStatus, at: String(last['queued_at']) } : null, nextAt: (next ?? null) as string | null,
  };
}
const tablesOf = (...drafts: (AutomationDraft | undefined)[]): Id<'table'>[] =>
  [...new Set(drafts.flatMap((one) => (one && 'tableId' in one.trigger && one.trigger.tableId ? [one.trigger.tableId] : [])))];
/** What runs belongs to nobody, so only what was allowed counts. */
const NOBODYS: ReturnType<typeof usableSecrets> = new Map();
/** All steps, in the order in which they are read. */
const kindsOf = (steps: readonly DraftStep[]): Step['type'][] =>
  steps.flatMap((step) => [step.type, ...(step.type === 'repeat' ? kindsOf(step.steps) : step.type === 'conditional' ? step.branches.flatMap((branch) => kindsOf(branch.steps)) : [])]);
/** Reading brings both into the same order and fills in what was left out. */
function isSame(draft: AutomationDraft, live: AutomationDraft): boolean {
  // Mostly so, and the list asks this for every automation.
  if (JSON.stringify(draft) === JSON.stringify(live)) return true;
  const [one, other] = [readDraft(draft), readDraft(live)];
  return JSON.stringify('definition' in one ? one.definition : draft) === JSON.stringify('definition' in other ? other.definition : live);
}

/** Switched off, at the end of the list. `made` is told the ID inside the transaction. `id`: where it is known beforehand. */
export function createAutomation(
  building: Building, { name, description, section, draft = EMPTY_DRAFT }: BodyOf<'createAutomation'>, made: (id: Id<'automation'>) => void, id = newId('automation'),
): Id<'automation'> {
  const { store, gate, baseId } = building;
  inTransaction(store.db, () => {
    prepared(store.db, "INSERT INTO automations (id, base_id, name, description, section, draft, state, position, created_at, changed_by) VALUES (?, ?, ?, ?, ?, ?, 'off', ?, ?, ?)")
      .run(id, baseId, name, description, section, JSON.stringify(draft), nextPosition(store.db, 'automations', baseId), new Date(store.nowMs).toISOString(), gate.userId);
    saveScripts(building, id, EMPTY_DRAFT, draft);
    made(id);
  });
  return id;
}

/** What is left out stays as it is. Nothing that runs changes here, except how many may run at once. */
export function updateAutomation(building: Building, id: Id<'automation'>, { ifRevision, ...changes }: BodyOf<'updateAutomation'>): void {
  const { store: { db }, gate, baseId } = building;
  inTransaction(db, () => {
    const stored = storedAutomation(db, baseId, id);
    needSameRevision(stored, ifRevision);
    if (changes.draft) saveScripts(building, id, stored.draft, changes.draft);
    const { name, description, section, draft, parallelRuns } = { ...stored, ...withoutGaps(changes) };
    prepared(db, 'UPDATE automations SET name = ?, description = ?, section = ?, draft = ?, parallel_runs = ?, revision = revision + 1, changed_by = ? WHERE id = ?')
      .run(name, description, section, JSON.stringify(draft), parallelRuns, gate.userId, id);
  });
}
/** Part of saving a draft: who may bring in or change a script (decision 002) or an email (029), and with which secrets (024). */
function saveScripts(building: Building, id: Id<'automation'>, before: AutomationDraft, after: AutomationDraft): void {
  const { store: { db, nowMs }, writesScripts, sendsMail } = building;
  if (!writesScripts) needScriptRight(before, after);
  if (!sendsMail) needMailRight(before, after);
  const changed = changedScripts(before, after);
  needSecrets(building, usesIn(db, id, null), changed);
  allowChanged(building, id, after, changed, new Date(nowMs).toISOString());
}
const withoutGaps = <T extends object>(changes: T): { [K in keyof T]?: Exclude<T[K], undefined> } => Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };

export function needSameRevision({ revision }: Pick<StoredAutomation, 'revision'>, seen: number | undefined): void {
  if (seen !== undefined && seen !== revision) throw new AppError('conflict', 'Somebody else changed this automation in the meantime. Load it again before you change it', { path: ['ifRevision'] });
}

/** In front of another one, or with null at the end. The order says nothing about what runs first, except where two start at the same moment. */
export function moveAutomation({ store: { db }, baseId }: Building, id: Id<'automation'>, { before, section }: BodyOf<'moveAutomation'>): void {
  inTransaction(db, () => {
    storedAutomation(db, baseId, id);
    if (before !== null) storedAutomation(db, baseId, before);
    if (before !== id) place(db, 'automations', baseId, id, before);
    if (section !== undefined) prepared(db, 'UPDATE automations SET section = ? WHERE id = ?').run(section, id);
  });
}
