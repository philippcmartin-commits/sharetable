import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { ask, fileForm, house, when } from './house.ts';
import type { House, Kind } from './house.ts';

/** Forms for people who are signed in: of the base through a view, of an interface through a page. */
let h: House;
let guestId: string;
beforeAll(async () => {
  h = await house();
  await h.person('ed', 'editor');
  await h.person('vic', 'viewer');
  await h.person('out', null);
  guestId = await h.person('guest', null);
  h.guest(guestId, 'editor');
  h.guest(await h.person('looker', null), 'viewer');
}, 60_000);
const rule = (fieldId: string, access: string) => h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal: { type: 'everyone' }, fieldId, access });

describe('a view', () => {
  it('is for people who may add records, and answers others like one that does not exist', async () => {
    const form = await h.form('view', [ask(h.name)]);
    expect((await h.must('ed', 'GET', h.formOf(form))).questions).toMatchObject([{ fieldId: h.name, field: { name: 'Name', type: 'text' } }]);
    await refused(h.send('vic', 'GET', h.formOf(form)), 'notAllowed');
    await refused(h.submit('vic', form, {}), 'notAllowed');
    for (const who of ['out', 'guest']) for (const id of [form, newId('view'), newId('page')]) await refused(h.send(who, 'GET', h.formOf(id)), 'notFound');
    const grid = h.db.prepare("SELECT id FROM views WHERE type = 'grid' LIMIT 1").get()?.['id'];
    if (grid) await refused(h.send('ed', 'GET', h.formOf(String(grid))), 'notFound');
    await h.must('ada', 'DELETE', `${h.table}/views/${form}`);
    await refused(h.submit('ed', form, {}), 'notFound');
  });
  it('that is personal is only for its owner', async () => {
    const config = { type: 'form', title: '', intro: '', thanks: '', fields: [ask(h.name)] };
    const { id } = await h.must('ed', 'POST', `${h.table}/views`, { name: 'Mine', personal: true, config });
    expect((await h.send('ed', 'GET', h.formOf(id))).status).toBe(200);
    await refused(h.send('ada', 'GET', h.formOf(id)), 'notFound');
    await refused(h.submit('ada', id, {}), 'notFound');
  });
  it('tells who made the record, that it came from a form, and its ID', async () => {
    const form = await h.form('view', [ask(h.name)]);
    const { recordId } = (await h.submit('ed', form, { [h.name]: 'Roof' })).body;
    const [entry] = (await h.must('ed', 'GET', `${h.table}/records/${recordId}/history`)).entries;
    expect(entry).toMatchObject({ kind: 'recordCreated', via: 'form', by: { name: 'ed' } });
    expect(entry).not.toHaveProperty('formLink');
  });
});

describe('a page', () => {
  it('is for people of the interface, who get no more than the form', async () => {
    const page = await h.form('page', [ask(h.name)]);
    expect((await h.must('guest', 'GET', h.formOf(page))).questions).toHaveLength(1);
    // Nobody on this page can see records.
    expect((await h.submit('guest', page, { [h.name]: 'From a guest' })).body).toEqual({ recordId: null });
    expect(h.cells().at(-1)).toMatchObject({ [h.name]: 'From a guest' });
    await refused(h.send('guest', 'POST', `${h.table}/records/query`, {}), 'notFound');
    await refused(h.submit('looker', page, {}), 'notAllowed');
    await refused(h.submit('out', page, {}), 'notFound');
  });
  it('shows its draft to builders only, and sends what is published', async () => {
    const page = await h.form('page', [ask(h.name)]);
    h.db.prepare("UPDATE pages SET draft = json_set(draft, '$.fields[1]', json(?)) WHERE id = ?").run(JSON.stringify(ask(h.notes)), page);
    const count = async (who: string, more = '') => (await h.send(who, 'GET', `${h.formOf(page)}${more}`)).body.questions?.length ?? 'closed';
    expect([await count('ada'), await count('ada', '?draft=1'), await count('guest'), await count('guest', '?draft=1')]).toEqual([1, 2, 1, 'closed']);
    await refused(h.submit('ada', page, { [h.notes]: 'x' }), 'invalidValue');
    h.db.prepare('UPDATE pages SET published = NULL WHERE id = ?').run(page);
    expect([await count('ada'), await count('ada', '?draft=1')]).toEqual(['closed', 2]);
    await refused(h.submit('ada', page, {}), 'notFound');
  });
  it('does not let a builder find out hidden values with a draft that offers records by them', async () => {
    const [first] = [await h.makeProject('Tower', 'Secret stage')];
    const draft = await h.form('page', [ask(h.project, { linkChoices: when(h.stage, 'is', 'Secret stage') })]);
    const builder = await h.person('builder', 'creator');
    const { id } = await h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal: { type: 'user', id: builder }, fieldId: h.stage, access: 'hidden' });
    expect((await h.must('ada', 'GET', `${h.formOf(draft)}?draft=1`)).questions).toMatchObject([{ hasChoices: true }]);
    expect((await h.must('builder', 'GET', `${h.formOf(draft)}?draft=1`)).questions).toEqual([]);
    await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
    await h.must('ada', 'POST', `${h.inBase}/tables/${h.projects}/records/delete`, { ids: [first] });
  });
});

describe.each<Kind>(['view', 'page'])('rights to single fields, in a %s', (kind) => {
  const who = kind === 'view' ? 'ed' : 'guest';
  it('decide what a person is asked, but not what the builder fills in', async () => {
    const form = await h.form(kind, [ask(h.name), ask(h.hours), ask(h.notes, { asked: false, defaultValue: 'From the form' })]);
    const rules = [await rule(h.hours, 'readOnly'), await rule(h.notes, 'hidden')];
    const seen = await h.send(who, 'GET', h.formOf(form));
    expect(h.questionsOf(seen.body)).toEqual([h.name]);
    expect(JSON.stringify(seen.body)).not.toMatch(new RegExp(`${h.notes}|${h.hours}|From the form`));
    await refused(h.submit(who, form, { [h.hours]: 1 }), 'invalidValue', 'not in the form');
    await refused(h.submit(who, form, { [h.notes]: 'Mine' }), 'invalidValue', 'not in the form');
    expect((await h.submit(who, form, { [h.name]: 'Sent' })).status).toBe(200);
    expect(h.cells().at(-1)).toMatchObject({ [h.name]: 'Sent', [h.notes]: 'From the form' });
    for (const { id } of rules) await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
  });
  it('close the form if an answer is needed that the person cannot give', async () => {
    const form = await h.form(kind, [ask(h.name), ask(h.hours, { required: true })]);
    const { id } = await rule(h.hours, 'readOnly');
    await refused(h.submit(who, form, { [h.name]: 'Sent' }), 'notAllowed');
    await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
    expect((await h.submit(who, form, { [h.name]: 'Sent', [h.hours]: 1 })).status).toBe(200);
  });
});

describe('saving a form', () => {
  it('needs the right to every field that it fills in without asking', async () => {
    const maker = await h.person('maker', 'creator');
    const { id } = await h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal: { type: 'user', id: maker }, fieldId: h.notes, access: 'readOnly' });
    const config = (asked: boolean) => ({ type: 'form', title: '', intro: '', thanks: '', fields: [ask(h.notes, { asked, defaultValue: 'x' })] });
    await refused(h.send('maker', 'POST', `${h.table}/views`, { name: 'F', config: config(false) }), 'invalidValue', 'cannot change');
    const made = await h.must('maker', 'POST', `${h.table}/views`, { name: 'F', config: config(true) });
    await refused(h.send('maker', 'PUT', `${h.table}/views/${made.id}`, { config: config(false) }), 'invalidValue', 'cannot change');
    await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
    // A personal one from before the rule doesn't become everybody's either.
    const own = await h.must('maker', 'POST', `${h.table}/views`, { name: 'G', personal: true, config: config(false) });
    const again = await h.must('ada', 'PUT', `${h.inBase}/field-rules`, { principal: { type: 'user', id: maker }, fieldId: h.notes, access: 'readOnly' });
    await refused(h.send('maker', 'PUT', `${h.table}/views/${own.id}`, { personal: false }), 'invalidValue', 'cannot change');
    await h.must('ada', 'DELETE', `${h.inBase}/rules/${again.id}`);
    expect((await h.send('maker', 'PUT', `${h.table}/views/${own.id}`, { personal: false })).status).toBe(200);
  });
});

describe('linked records', () => {
  const search = (who: string, form: string, words: string) => h.send(who, 'POST', `${h.formOf(form)}/choices`, { fieldId: h.project, search: words });
  const names = (reply: { body: { choices?: { name: string }[] } }) => reply.body.choices?.map((one) => one.name);
  it('are offered as the builder wants it and as the person sees them', async () => {
    const [open, shut] = [await h.makeProject('Garden open', 'open'), await h.makeProject('Garden shut', 'shut')];
    const [free, chosen, page, bare] = [
      await h.form('view', [ask(h.project)]), await h.form('view', [ask(h.project, { linkChoices: when(h.stage, 'is', 'open') })]),
      await h.form('page', [ask(h.project, { linkChoices: when(h.stage, 'is', 'open') })]), await h.form('page', [ask(h.project)]),
    ];
    expect(names(await search('ed', free, 'garden'))).toEqual(['Garden open', 'Garden shut']);
    for (const [who, form] of [['ed', chosen], ['guest', page]] as const) {
      expect(names(await search(who, form, 'garden'))).toEqual(['Garden open']);
      expect((await h.submit(who, form, { [h.project]: [open] })).status).toBe(200);
      const no = await h.submit(who, form, { [h.project]: [shut] });
      expect([no.code, no.body.error.path]).toEqual(['notFound', ['values', h.project]]);
      expect((await h.submit(who, form, { [h.project]: [newId('record')] })).body.error.message).toBe(no.body.error.message);
    }
    // On a page somebody has to say which records may be known.
    expect((await h.must('guest', 'GET', h.formOf(bare))).questions).toEqual([]);
    await refused(search('guest', bare, 'garden'), 'notFound');
    await refused(h.submit('guest', bare, { [h.project]: [open] }), 'invalidValue');
    await refused(search('ed', chosen, 'g'), 'invalidRequest');
  });
  it('are not offered, suggested or taken where the person may not read their names', async () => {
    const record = await h.makeProject('Undercover', 'open');
    const linkChoices = when(h.stage, 'is', 'open');
    const forms = [await h.form('view', [ask(h.project, { linkChoices, defaultValue: [record] })]), await h.form('page', [ask(h.project, { linkChoices, defaultValue: [record] })])];
    const { id } = await rule(h.title, 'hidden');
    for (const [index, who] of (['ed', 'guest'] as const).entries()) {
      const form = forms[index] as string;
      const text = JSON.stringify(await h.must(who, 'GET', h.formOf(form)));
      expect(text).toContain('"hasChoices":false');
      for (const word of ['Undercover', record]) expect(text).not.toContain(word);
      expect(names(await search(who, form, 'under'))).toEqual([]);
      expect((await h.submit(who, form, { [h.project]: [record] })).code).toBe('notFound');
    }
    await h.must('ada', 'DELETE', `${h.inBase}/rules/${id}`);
    expect(names(await search('guest', forms[1] as string, 'under'))).toEqual(['Undercover']);
  });
  it('are the best twenty of many, those that begin with the text first', async () => {
    const form = await h.form('view', [ask(h.project)]);
    const all = Array.from({ length: 23 }, (_, at) => `Quay ${String.fromCodePoint(97 + ((at * 7) % 23))}`);
    for (const name of ['An old quay', ...all]) await h.makeProject(name);
    const { body } = await search('ed', form, 'QUAY');
    expect([names({ body }), body.more]).toEqual([all.toSorted().slice(0, 20), true]);
    expect((await search('ed', form, 'quay b')).body).toMatchObject({ choices: [{ name: 'Quay b' }], more: false });
    expect(names(await search('ed', form, 'old quay'))).toEqual(['An old quay']);
  });
  it('are left out when a rule hides them from this person', async () => {
    const [mine, hidden] = [await h.makeProject('Meadow one', 'open'), await h.makeProject('Meadow two', 'open')];
    const form = await h.form('view', [ask(h.project, { linkChoices: when(h.stage, 'is', 'open') })]);
    const limited = await h.person('limited', 'editor');
    await h.must('ada', 'PUT', `${h.inBase}/record-rules`, { principal: { type: 'user', id: limited }, tableId: h.projects, records: when(h.title, 'is', 'Meadow one') });
    expect(names(await search('limited', form, 'meadow'))).toEqual(['Meadow one']);
    expect((await h.submit('limited', form, { [h.project]: [mine] })).status).toBe(200);
    const no = await h.submit('limited', form, { [h.project]: [hidden] });
    expect([no.code, no.body.error.message]).toEqual(['notFound', (await h.submit('limited', form, { [h.project]: [newId('record')] })).body.error.message]);
  });
  it('are not taken away from another record', async () => {
    const reverse = JSON.parse(String(h.db.prepare('SELECT options FROM fields WHERE id = ?').get(h.project)?.['options'])).reverseFieldId;
    const project = await h.makeProject('Single home');
    await h.must('ada', 'PATCH', `${h.inBase}/tables/${h.projects}/fields/${reverse}`, { field: { type: 'link', options: { tableId: h.tasks, single: true } }, acceptLoss: true });
    const form = await h.form('view', [ask(h.project)]);
    expect(names(await search('ed', form, 'single'))).toEqual(['Single home']);
    expect((await h.submit('ed', form, { [h.project]: [project] })).status).toBe(200);
    expect(names(await search('ed', form, 'single'))).toEqual([]);
    await refused(h.submit('ed', form, { [h.project]: [project] }), 'notFound');
    await h.must('ada', 'PATCH', `${h.inBase}/tables/${h.projects}/fields/${reverse}`, { field: { type: 'link', options: { tableId: h.tasks, single: false } } });
  });
});

it('names only people of the base', async () => {
  const form = await h.form('view', [ask(h.owner)]);
  const colleague = await h.person('colleague', 'viewer');
  const outside = await h.person('outside', null);
  expect((await h.submit('ed', form, { [h.owner]: colleague })).status).toBe(200);
  const no = await h.submit('ed', form, { [h.owner]: outside });
  expect(no.body.error).toEqual({ code: 'notFound', message: 'This person does not exist', path: ['values', h.owner] });
  expect((await h.submit('ed', form, { [h.owner]: newId('user') })).body).toEqual(no.body);
});

describe('the same key', () => {
  it('saves one record, also at the same moment, and gives the same answer', async () => {
    const form = await h.form('view', [ask(h.name)]);
    const [before, key] = [h.cells().length, randomUUID()];
    const replies = await Promise.all([1, 2, 3, 4].map(() => h.submit('ed', form, { [h.name]: 'Once' }, key)));
    expect(new Set(replies.map((reply) => reply.body.recordId)).size).toBe(1);
    expect(replies.every((reply) => reply.status === 200)).toBe(true);
    expect(h.cells()).toHaveLength(before + 1);
    await refused(h.submit('ed', form, { [h.name]: 'Other' }, key), 'idempotencyMismatch');
    // Somebody else with the same key is somebody else.
    expect((await h.submit('ada', form, { [h.name]: 'Once' }, key)).body.recordId).not.toBe(replies[0]?.body.recordId);
  });
  it('of a refused answer can be used again', async () => {
    const form = await h.form('view', [ask(h.name, { required: true })]);
    const key = randomUUID();
    await refused(h.submit('ed', form, {}, key), 'invalidValue');
    expect((await h.submit('ed', form, { [h.name]: 'Now' }, key)).status).toBe(200);
  });
});

it('a file waits for the form of whoever sent it, and for its field', async () => {
  const form = await h.form('view', [ask(h.name), ask(h.files), ask(h.notes, { asked: false, defaultValue: 'x' })]);
  const upload = async (who: string, fieldId: string) => (await h.send(who, 'POST', `${h.formOf(form)}/files/${fieldId}`, fileForm('hello'))).body;
  const file = await upload('ed', h.files);
  expect(file).toEqual({ id: expect.stringMatching(/^att/), filename: 'note.txt', size: 5 });
  await refused(h.submit('ada', form, { [h.files]: [file.id] }), 'notFound');
  expect((await h.submit('ed', form, { [h.files]: [file.id] })).status).toBe(200);
  expect(h.cells().at(-1)).toMatchObject({ [h.files]: [file.id] });
  // It belongs to that record now.
  await refused(h.submit('ed', form, { [h.files]: [file.id] }), 'notFound');
  // Filled in without asking, and not there at all: the same answer.
  expect((await upload('ed', h.notes)).error).toEqual((await upload('ed', newId('field'))).error);
  expect((await upload('ed', h.name)).error.code).toBe('invalidRequest');
  expect((await upload('vic', h.files)).error.code).toBe('notAllowed');
});
