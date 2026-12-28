import { AppError, newId, phrase, startsFrom } from '@sharetable/shared';
import type { AutomationDraft, AutomationProblem, BodyOf, DraftStep, Id, RunSettings, Said, Trigger, TriggerData } from '@sharetable/shared';
import { definitionOf, filledIn } from '../data/automations/checks.ts';
import { problemsFor } from '../data/automations/definitions.ts';
import type { Building } from '../data/automations/definitions.ts';
import { newestOf } from '../data/automations/eventDetails.ts';
import { runIn, startOf } from '../data/automations/history.ts';
import { inBase } from '../data/automations/inBase.ts';
import { enqueue } from '../data/automations/queue.ts';
import type { NewRun } from '../data/automations/queue.ts';
import { scriptsIn } from '../data/automations/scripts.ts';
import { needNamedSecrets } from '../data/automations/secretUses.ts';
import { saveVersion, storedAutomation } from '../data/automations/stored.ts';
import { Sight } from '../data/records/sight.ts';
import { unknownRecord } from '../data/records/update.ts';
import type { Unsaid } from '../language/said.ts';
import { momentNow } from './matching/moments.ts';
import { snapshotOf } from './matching/snapshot.ts';
import { refuseProblems } from './publishing.ts';
import { nextTime } from './schedule/times.ts';

/** What a person starts by hand: tests, and a run once more. Each adds one run to the queue, and whoever calls it wakes the runner. */
interface Asking { building: Building; limits: RunSettings; address: string }
const refuse = (message: Said, ...path: string[]): never => { throw new AppError('invalidValue', message, { path }); };
const byHand = (): NewRun['startKey'] => `person:${newId('run')}`;

/** The draft as it is now, or one step of it, with a record as it is now. The draft is kept as a version of its own, so the history can show it. */
export function startTest({ building, limits, address }: Asking, id: Id<'automation'>, { recordId, stepId, earlier }: BodyOf<'testAutomation'>): Id<'run'> {
  const { store, baseId, gate } = building;
  const { draft } = storedAutomation(store.db, baseId, id);
  const problems = problemsFor(building, id, draft);
  const step = stepId === null ? null : wayTo(draft.steps, stepId)?.at(-1);
  refuseProblems(stepId === null ? problems : problemsAround(draft, stepId, problems));
  // Also for a script that nobody has changed: who tests decides with which values it runs, and sees what comes back.
  needNamedSecrets(building, scriptsIn(step ? { steps: [step] } : draft));
  if (earlier !== null && runIn(store.db, baseId, earlier)['automation_id'] !== id) throw new AppError('notFound', 'This run is one of another automation', { path: ['earlier'] });
  // Problems of the trigger always count, so it is complete.
  const trigger = (stepId === null ? definitionOf(draft) : filledIn(draft)).trigger as Trigger;
  const before = recordId === null && earlier !== null ? startOf(store.db, earlier).trigger : null;
  const data = before ?? triggerData(building, address, trigger, recordId);
  const { cause } = gate;
  return inBase(store, baseId, () => {
    const { db, nowMs } = store;
    const version = saveVersion(db, { id, definition: stepId === null ? definitionOf(draft) : filledIn(draft), kind: 'test', by: gate.userId, nowMs });
    return started(enqueue(db, nowMs, limits, { automationId: id, version, startKey: byHand(), ...(data.id ? { recordId: data.id } : {}), trigger: data, cause, test: { onlyStep: stepId, earlier } }));
  });
}
/** Of the trigger, the step with everything in it, and the lists of the groups around it. */
function problemsAround({ steps }: AutomationDraft, stepId: Id<'step'>, problems: readonly Unsaid<AutomationProblem>[]): Unsaid<AutomationProblem>[] {
  const way = wayTo(steps, stepId);
  const step = way?.at(-1);
  if (!way || !step) return refuse(phrase('This step is not in the draft any more'), 'stepId');
  const inside = new Set(idsIn(step));
  const around = new Set(way.map(({ id }) => id));
  return problems.filter((one) => one.stepId === null || inside.has(one.stepId) || (around.has(one.stepId) && one.path[0] === 'items'));
}
const stepsIn = (step: DraftStep): DraftStep[] => (step.type === 'repeat' ? step.steps : step.type === 'conditional' ? step.branches.flatMap((branch) => branch.steps) : []);
const idsIn = (step: DraftStep): Id<'step'>[] => [step.id, ...stepsIn(step).flatMap(idsIn)];
function wayTo(level: readonly DraftStep[], id: Id<'step'>): DraftStep[] | null {
  for (const step of level) {
    if (step.id === id) return [step];
    const inside = wayTo(stepsIn(step), id);
    if (inside) return [step, ...inside];
  }
  return null;
}

/** As if it happened now and the person who tests had done it. */
function triggerData({ store, gate }: Building, address: string, trigger: Trigger, recordId: Id<'record'> | null): TriggerData {
  const { nowMs } = store;
  const at = new Date(nowMs).toISOString();
  if (trigger.type === 'schedule') {
    if (recordId !== null) return refuse(phrase('This automation starts by the clock, so a test takes no record'), 'recordId');
    const next = nextTime(trigger.schedule, nowMs);
    return { schedule: { plannedFor: at, startedAt: at, next: next === null ? null : new Date(next).toISOString() } };
  }
  if (recordId === null) return refuse(phrase('Choose a record to test with'), 'recordId');
  return store.read(trigger.tableId, (stage) => {
    const record = stage.record(trigger.tableId, recordId);
    if (!record || !new Sight(stage, gate).row(record)) throw unknownRecord(['recordId']);
    const isTalk = trigger.type === 'commentCreated' || trigger.type === 'reactionAdded';
    const subject = isTalk ? newestOf(store.db, recordId, trigger) : null;
    if (isTalk && !subject) return refuse(trigger.type === 'commentCreated'
      ? phrase('This record has no comment that would start it. Choose one that has') : phrase('This record has no reaction that would start it. Choose one that has'), 'recordId');
    return snapshotOf(stage, address, momentNow(stage, record, nowMs), { kind: isTalk ? trigger.type : 'recordUpdated', at, subject, cause: gate.cause });
  });
}

/** With the same data and the version that is live now. Nobody checks the conditions of the trigger again: the person wants it to run. */
export function startAgain({ building: { store, baseId, gate }, limits }: Asking, runId: Id<'run'>): Id<'run'> {
  const { db } = store;
  const conflict = (message: Said): never => { throw new AppError('conflict', message); };
  const row = runIn(db, baseId, runId);
  const automationId = row['automation_id'] as Id<'automation'>;
  const { live, state } = storedAutomation(db, baseId, automationId);
  if (row['kind'] === 'test') return conflict(phrase('This was a test. Test the automation again instead'));
  if (row['status'] === 'queued' || row['status'] === 'running') return conflict(phrase('This run is not over yet'));
  if (!live) return conflict(phrase('This automation is not published'));
  if (state === 'pausedLoop') return conflict(phrase('This automation is paused, because it ran too often. Switch it on first'));
  const { trigger, definition } = startOf(db, runId);
  if (startsFrom(definition.trigger) !== startsFrom(live.definition.trigger)) return conflict(phrase('This automation starts in another way now, so the data of this run no longer fit'));
  const recordId = row['record_id'] as Id<'record'> | null;
  return inBase(store, baseId, () => started(enqueue(db, store.nowMs, limits, {
    automationId, version: live.version, startKey: byHand(), ...(recordId === null ? {} : { recordId }), trigger, cause: gate.cause, rerunOf: runId,
  })));
}

function started(run: ReturnType<typeof enqueue>): Id<'run'> {
  if (!run) throw new AppError('conflict', 'This record has started the automation too often within a minute. Wait a little and try again');
  return run.id;
}
