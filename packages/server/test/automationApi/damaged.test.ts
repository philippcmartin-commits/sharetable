import { expect, it } from 'vitest';
import { automationDraftSchema, newId, readDraft } from '@sharetable/shared';
import type { AutomationDefinition, FilterGroup, Id, Step, Trigger } from '@sharetable/shared';
import { create, from, item, say, step, text, update } from '../automations/running.ts';
import { office } from './office.ts';
import type { Office } from './office.ts';

const id = from('trigger', 'id');
const named = from('trigger', 'cells');
const fits = (o: Office): FilterGroup => ({ match: 'all', items: [{ fieldId: o.name, operator: 'is', value: 'x' }, { match: 'any', items: [{ fieldId: o.notes, operator: 'isEmpty' }] }] });

/** Each kind of step at least once, with conditions in groups and values from other steps on both sides. */
function steps(o: Office): Step[] {
  const find = step({ type: 'findRecords', tableId: o.tasks, limit: 10, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: o.name, operator: 'is', value: { expr: id, timeZone: null } }] } } });
  const loop = newId('step');
  const when = { match: 'all' as const, items: [
    { left: named, operator: 'isNotEmpty' as const },
    { match: 'any' as const, items: [{ left: id, operator: 'is' as const, value: { expr: from(find.id, 'records'), timeZone: 'Europe/Berlin' } }] },
  ] };
  return [
    create(o.log, { [o.entry]: text('Task ', id) }, { uniqueBy: [o.entry], whenExists: 'keep' }), update(o.tasks, id, { [o.name]: say('x') }), find,
    step({ type: 'sortList', list: from(find.id, 'records'), by: [{ path: ['cells', o.name], direction: 'asc' }] }),
    step({ type: 'runScript', code: '', inputs: { name: id }, secretNames: [], outputs: [{ name: 'sum', type: 'number' }] }),
    step({ type: 'conditional', branches: [
      { name: 'One', description: '', when, steps: [step({ type: 'repeat', items: from(find.id, 'records'), steps: [step({ type: 'conditional', branches: [{ name: '', description: '', when, steps: [step({ type: 'deleteRecord', tableId: o.tasks, recordId: item(loop, 'id') })] }] })] }, loop)] },
      { name: 'Two', description: '', when: null, steps: [] },
    ] }),
  ];
}
function triggers(o: Office, viewId: Id<'view'>): Trigger[] {
  const { tasks: tableId } = o;
  const schedule = { step: 1, start: '2026-12-14T08:00:00.000Z' };
  const daily = { ...schedule, times: [{ hour: 9, minute: 0 }], timeZone: 'Europe/Berlin' };
  return [
    { type: 'recordCreated', tableId }, { type: 'recordUpdated', tableId, viewId, fieldIds: [o.name] }, { type: 'recordMatches', tableId, filter: fits(o) }, { type: 'recordEntersView', tableId, viewId },
    { type: 'cellChanged', tableId, fieldId: o.name, from: fits(o), to: fits(o) }, { type: 'formSubmitted', tableId, formId: viewId }, { type: 'buttonClicked', tableId },
    { type: 'schedule', schedule: { every: 'hours', ...schedule }, missed: 'skip' }, { type: 'schedule', schedule: { every: 'weeks', ...daily, weekdays: [1] }, missed: 'skip' },
    { type: 'commentCreated', tableId, scope: 'all' }, { type: 'reactionAdded', tableId, scope: 'all', emoji: null },
  ];
}

/** Every place in a value, as the keys that lead to it. */
const placesIn = (value: unknown, before: readonly string[] = []): string[][] =>
  (typeof value === 'object' && value !== null ? Object.entries(value).flatMap(([key, inside]) => [[...before, key], ...placesIn(inside, [...before, key])]) : []);
function damaged(whole: object, place: readonly string[], change: (holder: Record<string, unknown>, key: string) => void): object {
  // Not `structuredClone`: what is used in two places would be damaged in both.
  const copy = JSON.parse(JSON.stringify(whole)) as object;
  const holder = place.slice(0, -1).reduce<Record<string, unknown>>((value, key) => value[key] as Record<string, unknown>, copy as Record<string, unknown>);
  change(holder, place.at(-1) ?? '');
  return copy;
}
const DAMAGE: Record<string, (holder: Record<string, unknown>, key: string) => void> = {
  removed: (holder, key) => { if (Array.isArray(holder)) holder.splice(Number(key), 1); else delete holder[key]; },
  null: (holder, key) => { holder[key] = null; },
  'another type': (holder, key) => { holder[key] = typeof holder[key] === 'string' ? 7 : 'x'; },
  'an odd object': (holder, key) => { holder[key] = { items: [null, { items: null }, { left: null, value: { expr: null } }], expr: { k: 'call', fn: 'map', args: [null] } }; },
};

/** Everything a person can ask about a draft. Whatever is wrong with it, nobody may get an error of the server. */
async function askEverything(o: Office, draft: object, what: string): Promise<void> {
  // Otherwise it is too many requests in one minute.
  o.clock.ms += 10_000;
  const answers = { create: await o.send('ada', 'POST', o.all, { name: 'A', draft }) };
  const accepted = automationDraftSchema.safeParse(draft);
  if (!accepted.success) { expect(answers.create.status, what).toBe(400); return; }
  expect(answers.create.status, `${what}: ${JSON.stringify(answers.create.body)}`).toBe(200);
  const one = `${o.all}/${answers.create.body.id}`;
  const read = await o.send('ada', 'GET', one);
  const isWhole = 'definition' in readDraft(accepted.data);
  expect([read.status, isWhole || read.body.problems.length > 0], what).toEqual([200, true]);
  for (const problem of read.body.problems) expect(problem, what).toEqual({ stepId: problem.stepId, path: expect.any(Array), message: expect.stringMatching(/./) });
  const hasProblems = read.body.problems.length > 0;
  expect((await o.send('ada', 'PATCH', one, { draft })).status, what).toBe(200);
  expect((await o.send('ada', 'GET', o.all)).status, what).toBe(200);
  expect((await o.send('ada', 'POST', `${one}/publish`, { andSwitchOn: true })).status, what).toBe(hasProblems ? 422 : 200);
  expect((await o.send('ada', 'GET', `${o.inBase}/uses?id=${o.name}`)).status, what).toBe(200);
  // One that is whole would really run.
  if (hasProblems) expect((await o.send('ada', 'POST', `${one}/test`, {})).status, what).toBe(422);
  for (const { id: stepId } of accepted.data.steps) if (hasProblems) expect((await o.send('ada', 'POST', `${one}/test`, { stepId })).status, what).toBe(422);
  await o.must('ada', 'DELETE', one);
}
async function damageAll(whole: (o: Office, viewId: Id<'view'>) => AutomationDefinition[], part: 'trigger' | 'steps', kinds: readonly string[]): Promise<void> {
  const o = await office();
  const config = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
  const viewId = (await o.must('ada', 'POST', `${o.inBase}/tables/${o.tasks}/views`, { name: 'V', config })).id;
  for (const definition of whole(o, viewId)) {
    expect(readDraft(definition), JSON.stringify(definition)).toHaveProperty('definition');
    for (const place of placesIn(definition).filter(([first]) => first === part)) {
      for (const kind of kinds) await askEverything(o, damaged(definition, place, DAMAGE[kind]!), `${place.join('.')} ${kind}`);
    }
  }
}

it('every trigger with any part of it damaged can be saved, read and listed, and says what is missing', async () => {
  await damageAll((o, viewId) => triggers(o, viewId).map((trigger) => ({ trigger, steps: [] })), 'trigger', Object.keys(DAMAGE));
}, 180_000);
it.each(Object.keys(DAMAGE))('every step with any part of it %s can be saved, read and listed, and says what is missing', async (kind) => {
  await damageAll((o) => [{ trigger: { type: 'recordCreated', tableId: o.tasks }, steps: steps(o) }], 'steps', [kind]);
}, 180_000);
