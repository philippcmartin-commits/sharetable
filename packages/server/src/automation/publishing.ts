import { AppError, EMPTY_DRAFT, phrase, readDraft } from '@sharetable/shared';
import type { AutomationDefinition, BodyOf, Id } from '@sharetable/shared';
import { definitionOf } from '../data/automations/checks.ts';
import { needSameRevision, problemsFor } from '../data/automations/definitions.ts';
import type { Building } from '../data/automations/definitions.ts';
import { needRightToPublish } from '../data/automations/mailSteps.ts';
import { changedScripts } from '../data/automations/scripts.ts';
import { needSecrets, usesIn } from '../data/automations/secretUses.ts';
import { saveVersion, storedAutomation } from '../data/automations/stored.ts';
import { removeRow, setLive, setState } from '../data/automations/states.ts';
import { forget } from '../data/automations/schedules.ts';
import { heldAutomations } from '../data/backups/installation.ts';
import type { Matcher } from './matching/matcher.ts';
import { prepareSchedule } from './schedule/rounds.ts';

type Switching = Pick<Matcher, 'switching'>;
interface Publishing { matcher: Switching; /** Adds the runs of schedules whose time has come. */ schedule(): void }
type AutomationId = Id<'automation'>;

/** For a problem anywhere in what is to run. The answer names the first one, and reading the automation gives all of them. */
export function refuseProblems(problems: ReturnType<typeof problemsFor>): void {
  const [first] = problems;
  if (!first) return;
  const said = problems.length > 1 ? phrase('This is not finished yet. {problem}, and {count} more', { problem: first.message, count: problems.length - 1 }) : phrase('This is not finished yet. {problem}', { problem: first.message });
  throw new AppError('invalidValue', said, { path: ['draft', ...(first.stepId ? [first.stepId] : ['trigger']), ...first.path] });
}

/** The draft becomes what runs. Who publishes a script that is new or another one needs its secrets, as for changing it. Events until now count for the version before. One that is off or paused stays so unless `andSwitchOn`. */
export function publish({ matcher, schedule }: Publishing, building: Building, id: AutomationId, { ifRevision, andSwitchOn }: BodyOf<'publishAutomation'>): void {
  const { store, baseId, gate } = building;
  const stored = storedAutomation(store.db, baseId, id);
  needSameRevision(stored, ifRevision);
  if (!building.sendsMail) needRightToPublish(stored.draft);
  refuseProblems(problemsFor(building, id, stored.draft));
  const definition = definitionOf(stored.draft);
  const { live } = stored;
  needSecrets(building, live ? usesIn(store.db, id, live.version) : new Map(), changedScripts(live ? readAgain(live.definition) : EMPTY_DRAFT, definition));
  if (stored.state === 'on') schedule();
  matcher.switching(baseId, [id], () => {
    const { db, nowMs } = store;
    setLive(db, id, saveVersion(db, { id, definition, kind: 'published', by: gate.userId, nowMs }));
    if (andSwitchOn) setState(db, id, 'on');
    if (andSwitchOn || stored.state === 'on') prepareSchedule(db, { id, definition }, nowMs);
  });
}

/** Settings that came later have their usual value, so what is the same looks the same. */
function readAgain(live: AutomationDefinition): AutomationDefinition { const read = readDraft(live); return 'definition' in read ? read.definition : live; }

/** On also ends a pause. Off: what happened until now still counts, and runs in the queue are carried out. */
export function switchTo({ matcher }: Publishing, { store, baseId }: Building, id: AutomationId, on: boolean): void {
  const { state, live } = storedAutomation(store.db, baseId, id);
  if (on && !live) throw new AppError('conflict', 'This automation was never published. Publish it first, then switch it on');
  matcher.switching(baseId, on ? [id] : [], () => {
    // Switching on what is on already must not skip a time that is due.
    if (on && live && state !== 'on') { setState(store.db, id, 'on'); prepareSchedule(store.db, { id, definition: live.definition }, store.nowMs); }
    if (!on) { setState(store.db, id, 'off'); forget(store.db, id); }
  });
}

/** All of one base at once. */
export async function switchOnHeld({ matcher }: Publishing, store: Building['store'], baseId: Id<'base'>, ids: readonly AutomationId[]): Promise<void> {
  for (const { live } of ids.map((id) => storedAutomation(store.db, baseId, id))) if (live && 'tableId' in live.definition.trigger) await store.memory.ready(live.definition.trigger.tableId);
  matcher.switching(baseId, ids, () => {
    // Meanwhile somebody can have decided about one of them.
    for (const { id } of heldAutomations(store.db).filter((one) => ids.includes(one.id))) {
      const { live } = storedAutomation(store.db, baseId, id);
      if (live) { setState(store.db, id, 'on'); prepareSchedule(store.db, { id, definition: live.definition }, store.nowMs); }
    }
  });
}

/** Into the trash. It comes back switched off. */
export function removeAutomation({ matcher }: Publishing, { store, baseId }: Building, id: AutomationId): void {
  storedAutomation(store.db, baseId, id);
  matcher.switching(baseId, [], () => { setState(store.db, id, 'off'); forget(store.db, id); removeRow(store.db, id, store.nowMs); });
}
