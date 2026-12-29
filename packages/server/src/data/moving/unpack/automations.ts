import { automationDraftSchema, phrase, readDraft } from '@toastable/shared';
import type { AutomationDraft, Field, Id, Parcel, Said } from '@toastable/shared';
import { inTransaction } from '../../../db/open.ts';
import { asValue } from '../../../language/said.ts';
import { createAutomation, problemsFor, updateAutomation } from '../../automations/definitions.ts';
import type { Building } from '../../automations/definitions.ts';
import { mailStepsIn } from '../../automations/mailSteps.ts';
import { scriptsIn, secretsNamedIn } from '../../automations/scripts.ts';
import { setLive } from '../../automations/states.ts';
import { saveVersion } from '../../automations/stored.ts';
import { writeField } from '../../structure/fields.ts';
import { Breaks } from '../pace.ts';
import { unfit } from './fieldInput.ts';
import { fittingName, fittingText, named } from './names.ts';
import type { Making } from './views.ts';
import type { ArrivingTable } from './structure.ts';

type There = Parcel['automations'][number];
interface ArrivedAutomation { id: Id<'automation'>; there: There; draft: AutomationDraft }
const buildingOf = ({ store, gate, baseId }: Making): Building => ({ store, gate, baseId, writesScripts: true, sendsMail: true });

/** All drafts, switched off. What they name can still be on its way, so `publishAutomations` looks at that later. */
export async function arriveAutomations(making: Making, automations: readonly There[]): Promise<ArrivedAutomation[]> {
  const { renewal, left, progress } = making;
  const breaks = new Breaks();
  const arrived = new Map<string, ArrivedAutomation>();
  for (const there of automations) {
    progress.check();
    await breaks.maybe();
    const name = fittingName(there.name, 'Automation'); // no text
    const lose = (why: Said): void => { left.add({ where: name, what: 'automation', how: 'missing', why, original: there.draft }); };
    if (arrived.has(there.id)) { lose(phrase('Another automation has the same ID')); continue; }
    const parsed = automationDraftSchema.safeParse(renewal.inside(there.draft));
    if (!parsed.success) { lose(unfit(parsed.error)); continue; }
    const input = { name, description: fittingText(left, 'automation', name, there.description), section: there.section.trim(), draft: parsed.data };
    const building = buildingOf(making);
    const id = createAutomation(building, input, () => undefined, renewal.id('automation', there.id));
    if (there.parallelRuns !== 1) updateAutomation(building, id, { parallelRuns: there.parallelRuns });
    named(left, 'automation', name, there.name, name);
    arrived.set(there.id, { id, there, draft: parsed.data });
  }
  return [...arrived.values()];
}

/** Buttons in tables. Their fields were made first, without the automation. */
export function connectButtons({ store: { db, memory }, baseId, left, renewal }: Making, tables: readonly ArrivingTable[], automations: readonly ArrivedAutomation[]): void {
  const there = new Set<string>(automations.map((one) => one.id));
  inTransaction(db, () => {
    for (const table of tables) for (const { there: { options }, field } of table.fields.values()) {
      const old = typeof options === 'object' && options !== null && 'automationId' in options ? options.automationId : null;
      if (field.type !== 'button' || field.options.address || typeof old !== 'string') continue;
      const automationId = renewal.id('automation', old as Id<'automation'>);
      if (there.has(automationId)) writeField(db, { ...field, options: { ...field.options, automationId } } as Field);
      else left.add({ where: `${table.name} / ${field.name}`, what: 'field', how: 'changed', why: phrase('The automation of this button is not there') });
    }
  });
  memory.schemaChanged(baseId);
}

/** What ran before can be switched on again with one click, if it would pass the check of a request now. Returns the names of all secrets that scripts use. */
export async function publishAutomations(making: Making, automations: readonly ArrivedAutomation[]): Promise<string[]> {
  const { store: { db, nowMs }, gate, renewal, left, progress } = making;
  const [breaks, secrets] = [new Breaks(), new Set<string>()];
  const building = buildingOf(making);
  for (const { id, there, draft } of automations) {
    progress.check();
    await breaks.maybe();
    const where = fittingName(there.name, 'Automation'); // no text
    const say = (why: Said): void => { left.add({ where, what: 'automation', how: 'changed', why }); };
    const published = there.published === null ? null : automationDraftSchema.safeParse(renewal.inside(there.published));
    for (const one of [draft, ...(published?.success ? [published.data] : [])]) for (const script of scriptsIn(one)) for (const name of secretsNamedIn(script)) secrets.add(name);
    // Secrets never come along, and somebody could have removed one here too. The report names them, and until they are there again and allowed for this script a run fails.
    const problem = problemsFor(building, id, published?.success ? published.data : draft).find(({ path }) => !path.includes('secretNames'));
    if (!published) { if (problem) say(phrase('It has to be finished before it can be published. {problem}', { problem: asValue(problem.message) })); continue; }
    const read = published.success ? readDraft(published.data) : null;
    if (!read || !('definition' in read) || problem) { say(phrase('It was published before and has to be published again. {problem}', { problem: asValue(problem?.message ?? phrase('Its settings are not complete')) })); continue; }
    // Whoever publishes answers for the emails, and nobody has done that here.
    if (mailStepsIn(read.definition).length > 0) { say(phrase('It was published before and sends emails. Somebody who may send emails has to publish it again')); continue; }
    inTransaction(db, () => { setLive(db, id, saveVersion(db, { id, definition: read.definition, kind: 'published', by: gate.userId, nowMs })); });
  }
  return [...secrets].sort();
}
