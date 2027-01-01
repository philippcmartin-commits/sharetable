import { newId } from '@toastable/shared';
import type { FormQuestion, Id } from '@toastable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { ask, house, when } from './house.ts';
import type { House } from './house.ts';

/** What a form does with the default values of the fields. The tasks begin with 5 hours, "Open", today and whoever makes them. */
let h: House;
let ada: string;
const value = (one: unknown) => ({ is: 'value', value: one });
const begin = (fieldId: Id<'field'>, one: unknown) => h.must('ada', 'PATCH', `${h.table}/fields/${fieldId}`, { field: { default: one } });
beforeAll(async () => {
  h = await house();
  ada = String(h.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id']);
  await begin(h.hours, value(5));
  await begin(h.status, value(h.options.Open));
  await begin(h.due, { is: 'now' });
  await begin(h.owner, { is: 'maker' });
  await begin(h.stars, value(3));
}, 60_000);

const cells = (id: string) => JSON.parse(String(h.db.prepare('SELECT cells FROM records WHERE id = ?').get(id)?.['cells'])) as Record<string, unknown>;
const newest = () => cells(String(h.db.prepare('SELECT id FROM records WHERE table_id = ? ORDER BY number DESC LIMIT 1').get(h.tasks)?.['id']));
const suggested = (questions: FormQuestion[]) => Object.fromEntries(questions.map(({ fieldId, defaultValue }) => [fieldId, defaultValue]));
const today = () => new Date(h.clock.ms).toISOString().slice(0, 10);

describe('for people of the base', () => {
  it('a question begins with the default value, unless the form has its own', async () => {
    const id = await h.form('view', [ask(h.name), ask(h.hours, { defaultValue: 8 }), ask(h.status), ask(h.due), ask(h.owner)]);
    const { questions } = await h.must('ada', 'GET', h.formOf(id));
    expect(suggested(questions)).toEqual({ [h.name]: undefined, [h.hours]: 8, [h.status]: h.options.Open, [h.due]: today(), [h.owner]: { id: ada, name: 'Ada' } });
  });
  it('an emptied question stays empty, and a field without a question gets its default value', async () => {
    const id = await h.form('view', [ask(h.name), ask(h.hours)]);
    const { body } = await h.submit('ada', id, { [h.name]: 'Emptied', [h.hours]: null });
    const saved = cells(body.recordId);
    expect(saved[h.hours] ?? null).toBeNull();
    expect(saved).toMatchObject({ [h.status]: h.options.Open, [h.due]: today(), [h.owner]: ada, [h.stars]: 3 });
    const left = await h.submit('ada', id, { [h.name]: 'Left out' });
    expect(cells(left.body.recordId)[h.hours] ?? null, 'whoever sends it says what stood there').toBeNull();
  });
  it('a question that was not asked because of its condition stays empty', async () => {
    const id = await h.form('view', [ask(h.name), ask(h.hours, { showIf: when(h.name, 'is', 'Big') }), ask(h.done, { asked: false, defaultValue: false }), ask(h.stars, { showIf: when(h.done, 'is', true) })]);
    const { body } = await h.submit('ada', id, { [h.name]: 'Small' });
    const saved = cells(body.recordId);
    expect([saved[h.hours] ?? null, saved[h.stars] ?? null, saved[h.status]]).toEqual([null, null, h.options.Open]);
  });
  it('what the form writes itself wins', async () => {
    const id = await h.form('view', [ask(h.name), ask(h.hours, { asked: false, defaultValue: 1 })]);
    const { body } = await h.submit('ada', id, { [h.name]: 'Fixed' });
    expect(cells(body.recordId)[h.hours]).toBe(1);
  });
  it('but never the ID of an option after its field has become a text', async () => {
    const { id: kind } = await h.must('ada', 'POST', `${h.table}/fields`, { name: 'Kind', type: 'singleSelect', options: { options: [{ id: newId('option'), name: 'Small', color: 'blue' }] } });
    const option = JSON.parse(String(h.db.prepare('SELECT options FROM fields WHERE id = ?').get(kind)?.['options'])) as { options: { id: string }[] };
    const id = await h.form('view', [ask(h.name), ask(kind, { asked: false, defaultValue: option.options[0]?.id })]);
    await h.must('ada', 'PATCH', `${h.table}/fields/${kind}`, { field: { type: 'text', options: {} }, acceptLoss: true });
    const { status, body } = await h.submit('ada', id, { [h.name]: 'Later' });
    expect([status, cells(body.recordId)[kind] ?? null]).toEqual([200, null]);
  });
});

describe('by link', () => {
  it('a question begins with it, and nobody learns of the others', async () => {
    const id = await h.form('view', [ask(h.name), ask(h.hours), ask(h.owner)]);
    const { secret } = await h.publish(id);
    const { body, text } = await h.open(secret);
    expect(suggested(body.form?.questions ?? body.questions)).toEqual({ [h.name]: undefined, [h.hours]: 5 });
    for (const hidden of [h.options.Open, h.status, h.due, h.owner, h.stars, ada, '"default"']) expect(text).not.toContain(hidden);
    const sent = await h.fill(secret, { [h.name]: 'From outside', [h.hours]: 5 });
    expect(sent.status, sent.text).toBe(200);
    for (const hidden of [h.options.Open, h.status, h.due, h.owner, h.stars, ada]) expect(sent.text).not.toContain(hidden);
    expect(newest()).toMatchObject({ [h.name]: 'From outside', [h.hours]: 5, [h.status]: h.options.Open, [h.due]: today(), [h.stars]: 3 });
    expect(newest()[h.owner] ?? null, 'no person made it').toBeNull();
    const guess = await h.fill(secret, { [h.name]: 'Guess', [h.stars]: 3 });
    expect(guess.status).toBe(422);
    const nothing = newId('field');
    const other = await h.fill(secret, { [h.name]: 'Guess', [nothing]: 3 });
    expect(guess.text.replaceAll(h.stars, 'field')).toBe(other.text.replaceAll(nothing, 'field'));
  });
  it('shows the default value of the moment it was published', async () => {
    const id = await h.form('view', [ask(h.name), ask(h.hours)]);
    const { secret } = await h.publish(id);
    await begin(h.hours, value(424242));
    const { body, text } = await h.open(secret);
    expect(suggested(body.form?.questions ?? body.questions)[h.hours]).toBe(5);
    expect(text).not.toContain('424242');
    expect((await h.links(id))[0].hasChanges).toBe(true);
    await begin(h.hours, value(5));
    expect((await h.links(id))[0].hasChanges).toBe(false);
  });
});
