import { beforeAll, describe, expect, it } from 'vitest';
import type { FormField } from '@sharetable/shared';
import { ask, house, when } from './house.ts';
import type { House, Kind } from './house.ts';

let h: House;
beforeAll(async () => { h = await house(); }, 60_000);

/** Every way in goes through the same questions. */
const WAYS = ['a view', 'a page', 'a link to a view', 'a link to a page'] as const;
/** Sends the answers and gives the new cells, or the refusal. */
async function sending(way: (typeof WAYS)[number], fields: FormField[]) {
  const kind: Kind = way.endsWith('page') ? 'page' : 'view';
  const form = await h.form(kind, fields);
  const secret = way.startsWith('a link') ? (await h.publish(form)).secret : null;
  return async (values: Record<string, unknown>) => {
    const before = h.cells().length;
    const reply = secret ? await h.fill(secret, values) : await h.submit('ada', form, values);
    if (reply.status !== 200) {
      expect(h.cells()).toHaveLength(before);
      return { code: reply.code, path: reply.body.error.path };
    }
    const { [h.number]: _, ...cells } = h.cells().at(-1) ?? {};
    expect(h.cells()).toHaveLength(before + 1);
    return cells;
  };
}

describe.each(WAYS)('filled in through %s', (way) => {
  it('saves what was answered, and leaves the rest empty', async () => {
    const send = await sending(way, [ask(h.name), ask(h.hours), ask(h.status), ask(h.tags), ask(h.done), ask(h.due)]);
    expect(await send({ [h.name]: 'Paint', [h.hours]: 2.5, [h.status]: h.options.Open, [h.tags]: [h.red], [h.done]: true, [h.due]: '2026-12-24' }))
      .toEqual({ [h.name]: 'Paint', [h.hours]: 2.5, [h.status]: h.options.Open, [h.tags]: [h.red], [h.done]: true, [h.due]: '2026-12-24' });
    expect(await send({ [h.name]: 'Only this' })).toEqual({ [h.name]: 'Only this' });
    expect(await send({})).toEqual({});
  });

  it('works out a chain of conditions from the answers before', async () => {
    const send = await sending(way, [
      ask(h.status), ask(h.name, { showIf: when(h.status, 'is', h.options.Open) }), ask(h.notes, { showIf: when(h.name, 'contains', 'roof') }), ask(h.hours, { showIf: when(h.notes, 'isNotEmpty') }),
    ]);
    const all = { [h.name]: 'New roof', [h.notes]: 'Leaks', [h.hours]: 4 };
    expect(await send({ [h.status]: h.options.Open, ...all })).toEqual({ [h.status]: h.options.Open, ...all });
    // Another first answer: everything that hangs on it was never asked, also at the end of the chain.
    expect(await send({ [h.status]: h.options.Done, ...all })).toEqual({ [h.status]: h.options.Done });
    expect(await send({ [h.status]: h.options.Open, ...all, [h.name]: 'Window' })).toEqual({ [h.status]: h.options.Open, [h.name]: 'Window' });
    expect(await send(all)).toEqual({});
  });
  it('takes a question that was not asked as empty for the next one', async () => {
    const send = await sending(way, [ask(h.done), ask(h.name, { showIf: when(h.done, 'is', true) }), ask(h.notes, { showIf: when(h.name, 'isEmpty') })]);
    expect(await send({ [h.name]: 'Dropped', [h.notes]: 'Asked, because the name is empty' })).toEqual({ [h.notes]: 'Asked, because the name is empty' });
    expect(await send({ [h.done]: true, [h.name]: 'Kept', [h.notes]: 'Dropped' })).toEqual({ [h.done]: true, [h.name]: 'Kept' });
  });

  it('needs an answer only to what was asked', async () => {
    const send = await sending(way, [ask(h.done), ask(h.name, { required: true, showIf: when(h.done, 'is', true) })]);
    expect(await send({})).toEqual({});
    for (const empty of [undefined, null, '']) expect(await send({ [h.done]: true, [h.name]: empty })).toEqual({ code: 'invalidValue', path: ['values', h.name] });
    expect(await send({ [h.done]: true, [h.name]: 'Here' })).toEqual({ [h.done]: true, [h.name]: 'Here' });
  });
  it('does not look at an answer to a question that was not asked, not even to refuse it', async () => {
    const send = await sending(way, [ask(h.done), ask(h.hours, { showIf: when(h.done, 'is', true) })]);
    expect(await send({ [h.hours]: 'no number' })).toEqual({});
    expect(await send({ [h.done]: true, [h.hours]: 'no number' })).toEqual({ code: 'invalidValue', path: ['values', h.hours] });
  });

  it('writes what the builder fills in, and refuses every try to say something about it', async () => {
    const send = await sending(way, [ask(h.name), ask(h.status, { asked: false, defaultValue: h.options.Done }), ask(h.notes, { showIf: when(h.status, 'is', h.options.Done) }), ask(h.hours, { showIf: when(h.status, 'is', h.options.Open) })]);
    expect(await send({ [h.name]: 'A', [h.notes]: 'Asked' })).toEqual({ [h.name]: 'A', [h.notes]: 'Asked', [h.status]: h.options.Done });
    // Filled in, never asked, not in the form, filled by the server, of another table, not there at all: one answer for all.
    for (const field of [h.status, h.hours, h.due, h.number, h.title, 'fldAAAAAAAAAAAAAA']) {
      expect(await send({ [h.name]: 'A', [field]: null })).toEqual({ code: 'invalidValue', path: ['values', field] });
    }
  });
});

it('a default is only a suggestion: what is not sent stays empty', async () => {
  const form = await h.form('view', [ask(h.name, { defaultValue: 'Suggested' })]);
  expect((await h.must('ada', 'GET', h.formOf(form))).questions[0]).toMatchObject({ defaultValue: 'Suggested' });
  await h.submit('ada', form, {});
  expect(h.cells().at(-1)).not.toHaveProperty(h.name);
});
