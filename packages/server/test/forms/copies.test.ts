import { beforeAll, describe, expect, it } from 'vitest';
import type { FormField } from '@sharetable/shared';
import { ask, house, when } from './house.ts';
import type { House, Kind } from './house.ts';

/** A link shows the form as it was published. What becomes of it when the table and the form go on changing. */
let h: House;
beforeAll(async () => { h = await house(); }, 60_000);

const field = (name: string, type: string, options: object = {}) => h.must('ada', 'POST', `${h.table}/fields`, { name, type, options }).then((made) => made.id);
const changeField = (id: string, body: object) => h.must('ada', 'PATCH', `${h.table}/fields/${id}`, body);
const remove = (id: string) => h.must('ada', 'DELETE', `${h.table}/fields/${id}`);
const restore = (id: string) => h.must('ada', 'POST', `${h.inBase}/trash/restore`, { id });
let made = 0;
const fresh = (type = 'text', options: object = {}) => field(`Extra ${made += 1}`, type, options);
const looks = async (secret: string) => { const { body, code } = await h.open(secret); return code ?? body.questions; };

describe.each<Kind>(['view', 'page'])('a link to a %s', (kind) => {
  it('goes on showing the copy until somebody publishes again', async () => {
    const form = await h.form(kind, [ask(h.name, { label: 'Your name' })], { title: 'Before' });
    const { id, secret } = await h.publish(form);
    await h.change(form, [ask(h.name), ask(h.notes)], { title: 'After' });
    expect((await h.open(secret)).body).toMatchObject({ title: 'Before', questions: [{ label: 'Your name' }] });
    expect((await h.fill(secret, { [h.notes]: 'x' })).code).toBe('invalidValue');
    expect(await h.links(form)).toMatchObject([{ hasChanges: true, problem: null }]);
    await h.link(form, id, { publishAgain: true });
    expect((await h.open(secret)).body).toMatchObject({ title: 'After', questions: [{}, {}] });
    expect((await h.fill(secret, { [h.notes]: 'x' })).status).toBe(200);
    expect(await h.links(form)).toMatchObject([{ hasChanges: false }]);
  });
  it('keeps the old name of a renamed field', async () => {
    const extra = await fresh();
    const form = await h.form(kind, [ask(extra)]);
    const { secret } = await h.publish(form);
    await changeField(extra, { field: { name: `New secret plan ${made}` } });
    expect(await looks(secret)).toMatchObject([{ field: { name: `Extra ${made}` } }]);
    expect((await h.links(form))[0].hasChanges).toBe(true);
    expect((await h.fill(secret, { [extra]: 'Still works' })).status).toBe(200);
  });
  it.each([
    ['deleted', (id: string) => remove(id)],
    ['of another type now', (id: string) => changeField(id, { field: { type: 'number', options: { precision: 0 } }, acceptLoss: true })],
  ])('leaves out a field that is %s, and is closed if that was required', async (_, change) => {
    const [first, second] = [await fresh(), await fresh()];
    const form = await h.form(kind, [ask(first), ask(second, { required: true }), ask(h.name)]);
    const { secret } = await h.publish(form);
    await change(first);
    expect((await looks(secret)).map((one: FormField) => one.fieldId)).toEqual([second, h.name]);
    expect((await h.fill(secret, { [first]: 'x', [second]: 'x' })).body.error).toMatchObject({ code: 'invalidValue', path: ['values', first] });
    expect((await h.fill(secret, { [second]: 'x' })).status).toBe(200);
    await change(second);
    expect(await looks(secret)).toBe('notFound');
    expect((await h.links(form))[0]).toMatchObject({ isOn: true, problem: expect.stringContaining('lost its field') });
  });
  it('opens again when a required field comes back from the trash', async () => {
    const extra = await fresh();
    const { secret } = await h.publish(await h.form(kind, [ask(extra, { required: true })]));
    await remove(extra);
    expect(await looks(secret)).toBe('notFound');
    await restore(extra);
    expect(await looks(secret)).toHaveLength(1);
  });
  it('never asks what hangs on a field that is gone', async () => {
    const extra = await fresh();
    // Also not with a condition that would be true of an empty field.
    const { secret } = await h.publish(await h.form(kind, [ask(extra), ask(h.name, { showIf: when(extra, 'isEmpty') }), ask(h.notes, { showIf: { match: 'any', items: [...when(extra, 'isEmpty').items, ...when(extra, 'isNotEmpty').items] } }), ask(h.hours)]));
    await remove(extra);
    expect((await looks(secret)).map((one: FormField) => one.fieldId)).toEqual([h.hours]);
  });
  it('never asks what hangs on a question that strangers don\'t get', async () => {
    const { secret } = await h.publish(await h.form(kind, [ask(h.owner), ask(h.name, { showIf: when(h.owner, 'isEmpty') }), ask(h.hours)]));
    expect((await looks(secret)).map((one: FormField) => one.fieldId)).toEqual([h.hours]);
  });
  it('offers the options of the copy as far as they still exist', async () => {
    const options = ['A', 'B', 'C'].map((name, index) => ({ id: `sel${String(index).repeat(13)}${kind === 'view' ? 1 : 2}`, name, color: 'blue' }));
    const [a, b, c] = options.map((option) => option.id);
    const extra = await fresh('singleSelect', { options: options.slice(0, 2) });
    const { secret } = await h.publish(await h.form(kind, [ask(extra)]));
    const setOptions = (list: object[]) => changeField(extra, { field: { type: 'singleSelect', options: { options: list } }, acceptLoss: true });
    await setOptions([{ ...options[1], name: 'Renamed' }, options[2] as object]);
    const [question] = await looks(secret);
    expect(question.field.options.options).toEqual([options[1]]);
    expect((await h.fill(secret, { [extra]: b })).status).toBe(200);
    for (const gone of [a, c]) expect((await h.fill(secret, { [extra]: gone })).code).toBe('invalidValue');
    // Nothing left to choose.
    await setOptions([options[2] as object]);
    expect(await looks(secret)).toEqual([]);
  });
  it('offers no records any more when the filter lost its field', async () => {
    const stage = (await h.must('ada', 'POST', `${h.inBase}/tables/${h.projects}/fields`, { name: `Stage ${made += 1}`, type: 'text', options: {} })).id;
    const project = await h.makeProject(`Filtered ${made}`);
    const { secret } = await h.publish(await h.form(kind, [ask(h.project, { linkChoices: when(stage, 'isEmpty') }), ask(h.name)]));
    expect(await looks(secret)).toMatchObject([{ fieldId: h.project, hasChoices: true }, {}]);
    await h.must('ada', 'DELETE', `${h.inBase}/tables/${h.projects}/fields/${stage}`);
    expect((await looks(secret)).map((one: FormField) => one.fieldId)).toEqual([h.name]);
    expect((await h.fill(secret, { [h.project]: [project] })).code).toBe('invalidValue');
  });
  it('leaves out what the builder filled in when it cannot be written any more', async () => {
    const extra = await fresh();
    const { secret } = await h.publish(await h.form(kind, [ask(extra, { asked: false, defaultValue: 'x' }), ask(h.name), ask(h.notes, { showIf: when(extra, 'is', 'x') })]));
    expect(await looks(secret)).toHaveLength(2);
    await remove(extra);
    expect((await looks(secret)).map((one: FormField) => one.fieldId)).toEqual([h.name]);
    expect((await h.fill(secret, { [h.name]: 'y' })).status).toBe(200);
    expect(h.cells().at(-1)).not.toHaveProperty(extra);
  });
});

it('is closed while the form is in the trash or its page is not published, and open again after', async () => {
  const [view, page] = [await h.form('view', [ask(h.name)]), await h.form('page', [ask(h.name)])];
  const [first, second] = [await h.publish(view), await h.publish(page)];
  const both = async () => [await looks(first.secret), await looks(second.secret)].map((one) => (one === 'notFound' ? 'closed' : 'open'));
  await h.must('ada', 'DELETE', `${h.table}/views/${view}`);
  h.db.prepare('UPDATE pages SET deleted_at = ? WHERE id = ?').run('2026-12-14T00:00:00.000Z', page);
  expect(await both()).toEqual(['closed', 'closed']);
  // Whoever manages links still finds them.
  expect((await h.must('ada', 'GET', `${h.inBase}/form-links`)).links.filter((link: { problem: string | null }) => link.problem?.includes('trash'))).toHaveLength(2);
  await restore(view);
  h.db.prepare('UPDATE pages SET deleted_at = NULL, published = NULL WHERE id = ?').run(page);
  expect(await both()).toEqual(['open', 'closed']);
  h.db.prepare('UPDATE pages SET published = draft WHERE id = ?').run(page);
  expect(await both()).toEqual(['open', 'open']);
  h.db.prepare('UPDATE interfaces SET deleted_at = ? WHERE id = ?').run('t', h.interfaceId);
  expect(await both()).toEqual(['open', 'closed']);
  h.db.prepare('UPDATE interfaces SET deleted_at = NULL WHERE id = ?').run(h.interfaceId);
  h.db.prepare('UPDATE bases SET deleted_at = ? WHERE id = ?').run('t', h.base);
  h.running.parts.store.memory.schemaChanged(h.base as `app${string}`, { tables: [], blank: new Set() }, []);
  expect(await both()).toEqual(['closed', 'closed']);
});
