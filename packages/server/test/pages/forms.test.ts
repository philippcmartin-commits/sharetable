import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FormField, FormView, Id, PageDraft } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { refused } from '../automationApi/office.ts';
import { ask, when } from '../forms/house.ts';
import { studio } from './studio.ts';
import type { Studio } from './studio.ts';

/** Forms on pages of an interface, through the routes from the first draft to the last answer. Guest has the interface and nothing else. */
let o: Studio;
let project: Id<'field'>;
let projects: Id<'table'>;
let title: Id<'field'>;
let person: Id<'field'>;
let seen: Id<'record'>;
let unseen: Id<'record'>;
beforeAll(async () => {
  o = await studio();
  projects = (await o.must('ada', 'POST', `${o.inBase}/tables`, { name: 'Projects', fields: [{ name: 'Title', type: 'text', options: {} }] })).id;
  title = o.db.prepare('SELECT id FROM fields WHERE table_id = ?').get(projects)?.['id'] as Id<'field'>;
  project = await o.link(o.tasks, projects, 'Project');
  person = await o.field(o.tasks, 'Person', 'singleUser');
  [seen, unseen] = [await o.add(projects, { [title]: 'Harbour' }), await o.add(projects, { [title]: 'Lighthouse' })];
  for (const who of ['bo', 'cy', 'dee', 'eve', 'pat']) await o.person(who, 'creator');
  await o.must('ada', 'PUT', `${o.inBase}/permissions`, { principal: { type: 'user', id: o.people.get('pat') }, scope: { level: 'base', id: o.base }, permission: 'form.publishLink' });
  await o.signIn('pat');
  await o.role('guest', 'interface', o.portal, 'editor');
}, 60_000);

const form = (fields: FormField[], tableId: Id<'table'> = o.tasks) => ({ type: 'form', tableId, title: 'Tell us', intro: '', thanks: '', fields });
const fixed = (fieldId: Id<'field'>, defaultValue: unknown): FormField => ask(fieldId, { asked: false, defaultValue });
const formOf = (id: string): string => `${o.inBase}/forms/${id}`;
const open = async (id: string, who = 'guest', more = ''): Promise<FormView> => o.must(who, 'GET', `${formOf(id)}${more}`);
const submit = (id: string, values: Record<string, unknown>, who = 'guest') => o.send(who, 'POST', formOf(id), { key: newId('record'), values });
const cellsOfLast = (tableId: string): Record<string, unknown> => JSON.parse(String(o.db.prepare('SELECT cells FROM records WHERE table_id = ? ORDER BY number DESC LIMIT 1').get(tableId)?.['cells']));
const now = async (id: string, who = 'ada'): Promise<PageDraft> => o.readDraft(id, who);

describe('somebody with the interface only', () => {
  it('fills in a page that was published, and never the draft', async () => {
    const draft = await o.draft(form([ask(o.name, { label: 'Your wish' }), ask(project, { linkChoices: when(title, 'is', 'Harbour') }), fixed(o.notes, 'From the page')]));
    await refused(o.send('guest', 'GET', formOf(draft.id)), 'notFound');
    await refused(submit(draft.id, { [o.name]: 'Too early' }), 'notFound');
    expect((await o.publish(draft)).status).toBe(200);

    const view = await open(draft.id);
    expect(view.questions.map(({ fieldId, label }) => [fieldId, label])).toEqual([[o.name, 'Your wish'], [project, undefined]]);
    // Not even that the form writes more than it asks.
    expect(JSON.stringify([view, await o.read(draft.id)])).not.toMatch(new RegExp(`From the page|${o.notes}`));
    expect((await o.must('guest', 'POST', `${formOf(draft.id)}/choices`, { fieldId: project, search: 'ou' })).choices).toEqual([{ id: seen, name: 'Harbour' }]);

    const sent = await submit(draft.id, { [o.name]: 'A bench', [project]: [seen] });
    expect([sent.status, sent.body]).toEqual([200, { recordId: null }]);
    expect(cellsOfLast(o.tasks)).toMatchObject({ [o.name]: 'A bench', [o.notes]: 'From the page' });
    await refused(submit(draft.id, { [o.name]: 'x', [project]: [unseen] }), 'notFound');
    await refused(submit(draft.id, { [o.notes]: 'Mine' }), 'invalidValue');

    await o.save(draft.id, form([ask(o.name), ask(o.hours)]));
    expect((await open(draft.id)).questions).toHaveLength(2);
    expect((await open(draft.id)).questions[1]?.fieldId).toBe(project);
    expect((await open(draft.id, 'ada', '?draft=1')).questions[1]?.fieldId).toBe(o.hours);
    await refused(o.send('guest', 'GET', `${formOf(draft.id)}?draft=1`), 'notFound');
    await refused(submit(draft.id, { [o.hours]: 1 }), 'invalidValue');
  });
  it('reads no record through the page of a form', async () => {
    const id = await o.page(form([ask(o.name)]));
    const record = await o.add(o.tasks, { [o.name]: 'Private' });
    const records = `${o.inBase}/tables/${o.tasks}/records`;
    await refused(o.send('guest', 'GET', `${records}/${record}?page=${id}`), 'notFound');
    await refused(o.send('guest', 'POST', `${records}/query?page=${id}`, {}), 'notFound');
    await refused(o.send('guest', 'POST', `${records}?page=${id}`, { records: [{ fields: { [o.name]: 'Beside the form' } }] }), 'notFound');
  });
});

describe('a form page needs the rights of the form', () => {
  it('every field that it fills in can be changed by whoever saves the draft', async () => {
    await o.fieldRule('bo', o.notes, 'readOnly');
    const config = form([ask(o.name), fixed(o.notes, 'x')]);
    await refused(o.send('bo', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: config }), 'invalidValue', 'fills in a field that you cannot change');
    const mine = await o.draft(form([ask(o.name)]), 'bo');
    await refused(o.save(mine.id, config, 'bo'), 'invalidValue', 'fills in a field that you cannot change');
    expect((await o.save(mine.id, config)).status).toBe(200);
    // A question may be prepared for somebody who can publish it.
    expect((await o.save((await o.draft(form([ask(o.name)]), 'bo')).id, form([ask(o.notes)]), 'bo')).status).toBe(200);
  });
  it('and every field that it asks, by whoever publishes it', async () => {
    for (const fields of [[ask(o.notes)], [ask(o.name), fixed(o.notes, 'x')]]) {
      const made = await o.draft(form(fields));
      await refused(o.publish(made, 'bo'), 'notAllowed', 'a field that you cannot change');
      await refused(submit(made.id, { [o.notes]: 'x' }), 'notFound');
      expect((await o.publish(made)).status).toBe(200);
    }
  });
  it('people and records that it fills in are known to whoever saves or publishes it', async () => {
    await o.recordRule('cy', projects, when(title, 'is', 'Harbour'));
    const config = (id: string) => form([ask(o.name), fixed(project, [id])]);
    await refused(o.send('cy', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: config(unseen) }), 'notAllowed', 'a person or a record that you cannot see');
    const made = await o.draft(config(seen), 'cy');
    await refused(o.save(made.id, config(unseen), 'cy'), 'notAllowed', 'a person or a record that you cannot see');
    // Somebody whom nobody in this base knows.
    await o.person('zed', null);
    await refused(o.send('bo', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: form([ask(o.name), fixed(person, o.people.get('zed'))]) }), 'notAllowed', 'a person or a record');
  });
  it('and the tables that it offers records of can be seen as a whole', async () => {
    const made = await o.draft(form([ask(o.name), ask(project, { linkChoices: when(title, 'isNotEmpty') })]));
    await o.recordRule('dee', projects, when(title, 'is', 'Harbour'));
    await refused(o.publish(made, 'dee'), 'notAllowed', 'everything that its links and lookups show');
    await o.role('eve', 'table', projects, 'none');
    await refused(o.publish(made, 'eve'), 'notAllowed', 'everything that its links and lookups show');
    expect((await o.publish(made)).status).toBe(200);
  });
  it('a question that would never be asked is a problem, and so is a value that does not fit', async () => {
    const number = await o.field(o.tasks, 'Number', 'autonumber');
    const files = await o.field(o.tasks, 'Files', 'attachment');
    for (const [fields, words] of [
      [[ask(o.name), ask(number)], 'worked out'], [[ask(o.name), ask(project)], 'which records can be chosen'], [[ask(o.name), fixed(o.hours, 'many')], 'does not fit the field'],
      [[ask(o.name), fixed(files, [])], 'does not fit the field'], [[fixed(o.notes, 'x')], 'asks nothing'], [[], 'asks nothing'],
    ] as const) await refused(o.publish(await o.draft(form([...fields]))), 'invalidValue', words);
  });
});

describe('a link to a form page', () => {
  const at = (id: string) => o.at(id);
  const restore = (who: string, id: string) => o.restore(who, id);
  const linkTo = async (id: string): Promise<{ id: string; secret: string }> => {
    await o.must('ada', 'POST', '/session/confirm', { password: PASSWORD });
    return o.must('ada', 'POST', `${formOf(id)}/links`, { name: 'Fair' });
  };
  const isOpen = async (secret: string): Promise<boolean> => {
    const answer = await fetch(`${o.running.url}/api/v1/forms/open`, { method: 'POST', headers: { origin: o.running.url, 'content-type': 'application/json' }, body: JSON.stringify({ secret }) });
    const text = await answer.text();
    if (answer.status !== 200) expect(JSON.parse(text).error.code).toBe('notFound');
    return answer.status === 200;
  };

  it('closes with the page, for strangers and for people', async () => {
    const id = await o.page(form([ask(o.name)]));
    const { secret } = await linkTo(id);
    const both = async () => [await isOpen(secret), (await o.send('guest', 'GET', formOf(id))).status === 200, (await submit(id, { [o.name]: 'x' })).status === 200];
    expect(await both()).toEqual([true, true, true]);
    await o.must('ada', 'DELETE', `${at(id)}/publish`);
    expect(await both()).toEqual([false, false, false]);
    await o.publish(await now(id));
    expect(await both()).toEqual([true, true, true]);
    for (const [address, gone] of [[at(id), id], [o.inPortal, o.portal]] as const) {
      await o.must('ada', 'DELETE', address);
      expect(await both()).toEqual([false, false, false]);
      await restore('ada', gone);
      expect(await both()).toEqual([true, true, true]);
    }
  });
  it('is open again after that only if whoever does it may open a form to strangers', async () => {
    const id = await o.page(form([ask(o.name)]));
    const { id: linkId, secret } = await linkTo(id);
    const closing = {
      page: [() => o.must('ada', 'DELETE', at(id)), (who: string) => restore(who, id)],
      interface: [() => o.must('ada', 'DELETE', o.inPortal), (who: string) => restore(who, o.portal)],
      publishing: [() => o.must('ada', 'DELETE', `${at(id)}/publish`), async (who: string) => o.publish(await now(id, who), who)],
      table: [() => o.must('ada', 'DELETE', `${o.inBase}/tables/${o.tasks}`), (who: string) => restore(who, o.tasks)],
    } as const;
    for (const [what, [close, bringBack]] of Object.entries(closing)) {
      for (const [who, opens] of [['pat', true], ['dee', false]] as const) {
        await close();
        expect([what, await isOpen(secret)]).toEqual([what, false]);
        await bringBack(who);
        expect((await o.send('guest', 'GET', formOf(id))).status).toBe(200);
        expect([what, who, await isOpen(secret)]).toEqual([what, who, opens]);
      }
      // Only closed: somebody who may opens it again.
      await o.must('pat', 'POST', '/session/confirm', { password: PASSWORD });
      await o.must('pat', 'PATCH', `${formOf(id)}/links/${linkId}`, { isOn: true });
      expect(await isOpen(secret)).toBe(true);
    }
  });
  it('stays open when somebody without that right publishes the page again, but not after it was another form', async () => {
    const id = await o.page(form([ask(o.name)]));
    const { secret } = await linkTo(id);
    const publishAs = async (who: string, config: object) => { await o.save(id, config); expect((await o.publish(await now(id, who), who)).status).toBe(200); };
    await publishAs('dee', form([ask(o.name), ask(o.hours)]));
    expect(await isOpen(secret)).toBe(true);
    await publishAs('ada', form([ask(title)], projects));
    expect(await isOpen(secret)).toBe(false);
    await publishAs('ada', form([ask(o.name)]));
    expect(await isOpen(secret)).toBe(true);
    await publishAs('ada', form([ask(title)], projects));
    await publishAs('bo', form([ask(o.name)]));
    expect(await isOpen(secret)).toBe(false);
  });
});
