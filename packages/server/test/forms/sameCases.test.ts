import { beforeAll, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FormField } from '@sharetable/shared';
import { formCases } from '../../../shared/test/formCases.ts';
import type { Key, Things } from '../../../shared/test/formCases.ts';
import { ask, house, when } from './house.ts';
import type { House } from './house.ts';

/** The app has the same cases in `packages/web/test/forms/asking.test.ts`. So both ask the same questions. */
let h: House;
let things: Things;
beforeAll(async () => {
  h = await house();
  const fields = { name: h.name, notes: h.notes, hours: h.hours, status: h.status, tags: h.tags, ready: h.done, due: h.due, stars: h.stars, project: h.project };
  things = { fields, open: h.options.Open, done: h.options.Done, red: h.red, green: h.green, north: await h.makeProject('Quay north', 'open'), south: await h.makeProject('Quay south', 'open') };
}, 60_000);

const nothing: Things = { fields: Object.fromEntries((['name', 'notes', 'hours', 'status', 'tags', 'ready', 'due', 'stars', 'project'] satisfies Key[]).map((key) => [key, newId('field')])) as Things['fields'], open: '', done: '', red: '', green: '', north: '', south: '' };
it.each(formCases(nothing).map(({ about }, index) => [about, index] as const))('%s', async (_, index) => {
  const { questions, answers, kept } = formCases(things)[index] ?? expect.fail();
  const byField = (keys: readonly Key[]) => Object.fromEntries(keys.map((key) => [things.fields[key], answers[key]]));
  const form = await h.form('view', questions.map(({ key, showIf }): FormField => ask(things.fields[key], { showIf: showIf ?? null, ...(key === 'project' ? { linkChoices: when(h.stage, 'is', 'open') } : {}) })));
  const reply = await h.submit('ada', form, byField(Object.keys(answers) as Key[]));
  expect(reply.status, reply.code).toBe(200);
  const { fields } = await h.must('ada', 'GET', `${h.table}/records/${reply.body.recordId}`);
  const found = (Object.keys(things.fields) as Key[]).filter((key) => ![null, undefined, false].includes(fields[things.fields[key]]) && fields[things.fields[key]].length !== 0);
  expect(found.toSorted()).toEqual(kept.toSorted());
});
