import { beforeEach, describe, expect, it } from 'vitest';
import type { Id, InterfaceSummary, PageConfig } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { dashboard, list, overview, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
beforeEach(async () => { o = await studio(); await o.person('bo', 'creator'); });
const create = (config: object, who = 'bo') => o.send(who, 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: config });
const NEVER = { field: 'fldAAAAAAAAAAAAAA', table: 'tblAAAAAAAAAAAAAA', page: 'pagAAAAAAAAAAAAAA', automation: 'wflAAAAAAAAAAAAAA' } as const;

describe('a draft names only what its builder can read', () => {
  it('a hidden field, a closed table and something that never was answer alike', async () => {
    const link = await o.link(o.tasks, o.log, 'Entries');
    const secret = await o.field(o.log, 'Secret', 'text');
    await o.fieldRule('bo', o.notes, 'hidden');
    await o.fieldRule('bo', secret, 'hidden');
    const other = (await o.must('ada', 'POST', `${o.inBase}/tables`, { name: 'Closed', fields: [{ name: 'Name', type: 'text', options: {} }] })).id as Id<'table'>;
    await o.role('bo', 'table', other, 'none');
    const alike = async (make: (id: never) => object, hidden: string, never: string) => {
      const [one, two] = [await create(make(hidden as never)), await create(make(never as never))];
      expect(one.code).toBe('invalidValue');
      expect(one.body.error).toEqual({ ...two.body.error, requestId: one.body.error.requestId });
    };
    await alike((id) => list(source(o.tasks, [o.name, id])), o.notes, NEVER.field);
    await alike((id) => list(source(o.tasks, [o.name, { fieldId: id, shown: false }], { filter: when(id, 'isEmpty') })), o.notes, NEVER.field);
    await alike((id) => list(source(o.tasks, [o.name, id])), o.entry, NEVER.field);
    await alike((id) => list(source(o.tasks, [{ fieldId: link, linkChoices: when(id, 'isEmpty') }])), secret, NEVER.field);
    await alike((id) => list(source(o.tasks, [{ fieldId: link, linkChoices: when(id, 'isEmpty') }])), o.name, NEVER.field);
    await alike((id) => dashboard({ kind: 'number', source: source(id, []), measure: { how: 'count', fieldId: null } }), other, NEVER.table);
    await alike((id) => ({ type: 'form', tableId: o.tasks, title: '', intro: '', thanks: '', fields: [{ fieldId: id, required: false, showIf: null, linkChoices: null }] }), o.notes, NEVER.field);
  });
  it('pages of another interface and automations of nowhere', async () => {
    const elsewhere = (await o.must('ada', 'POST', o.all, { name: 'Other' })).id;
    const foreign = (await o.must('ada', 'POST', `${o.all}/${elsewhere}/pages`, { name: 'Far', draft: overview() })).id;
    for (const id of [foreign, NEVER.page]) {
      await refused(create(overview(id)), 'invalidValue', 'page that does not exist');
      await refused(create(list(source(o.tasks, [o.name], { detailPageId: id }))), 'invalidValue', 'page that does not exist');
    }
    await refused(create(list(source(o.tasks, [o.name]), { buttons: [{ id: 'a', label: 'Go', automationId: NEVER.automation }] })), 'invalidValue', 'automation that does not exist');
  });
  it('an address with a page of another interface, or an interface of another base, is no address', async () => {
    const elsewhere = (await o.must('ada', 'POST', o.all, { name: 'Other' })).id;
    const id = await o.page(overview());
    const base = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Second', timeZone: 'UTC' })).id;
    for (const path of [`${o.all}/${elsewhere}/pages/${id}`, `/bases/${base}/interfaces/${o.portal}/pages/${id}`, `${o.inPortal}/pages/${NEVER.page}`, `${o.inPortal}/pages/${o.portal}`]) {
      await refused(o.send('ada', 'GET', path), 'notFound');
      await refused(o.send('ada', 'PATCH', path, { name: 'Mine' }), 'notFound');
      await refused(o.send('ada', 'DELETE', path), 'notFound');
    }
    expect((await o.read(id)).name).toBe('Page');
  });
});

describe('a page with something that this builder cannot see', () => {
  it('shows no word of what is compared with it, and cannot be saved or copied by them', async () => {
    const config = list(source(o.tasks, [o.name, { fieldId: o.notes, shown: false }], { filter: when(o.notes, 'contains', 'Topsecret') }), { color: { by: 'conditions', rules: [{ filter: when(o.notes, 'is', 'Topsecret'), color: 'red' }] } });
    const { id } = await o.draft(config);
    await o.fieldRule('bo', o.notes, 'hidden');
    const seen = await o.readDraft(id, 'bo');
    expect(JSON.stringify(seen)).not.toContain('Topsecret');
    expect(seen.problems.length).toBeGreaterThan(0);
    const words = 'uses a field or a table you cannot see';
    await refused(o.save(id, seen.config, 'bo'), 'notAllowed', words);
    await refused(o.save(id, overview(), 'bo'), 'notAllowed', words);
    await refused(o.send('bo', 'POST', `${o.at(id)}/copy`), 'notAllowed', words);
    // A name gives nothing away.
    expect((await o.send('bo', 'PATCH', o.at(id), { name: 'Mine' })).body.name).toBe('Mine');
    expect((await o.readDraft(id)).config).toMatchObject({ source: { filter: when(o.notes, 'contains', 'Topsecret') } });
  });
  it('nor with a table that is closed to them, even if no field is named', async () => {
    const { id } = await o.draft(dashboard({ kind: 'number', source: source(o.log, []), measure: { how: 'count', fieldId: null } }));
    await o.role('bo', 'table', o.log, 'none');
    await refused(o.save(id, overview(), 'bo'), 'notAllowed');
  });
  it('the same after the field was deleted, for whoever does not manage access', async () => {
    const { id } = await o.draft(list(source(o.tasks, [o.name, { fieldId: o.notes, shown: false }], { filter: when(o.notes, 'contains', 'Topsecret') })));
    await o.fieldRule('bo', o.notes, 'hidden');
    await o.remove(o.tasks, o.notes);
    expect(JSON.stringify(await o.readDraft(id, 'bo'))).not.toContain('Topsecret');
    await refused(o.save(id, overview(), 'bo'), 'notAllowed');
    expect(JSON.stringify(await o.readDraft(id))).toContain('Topsecret');
  });
  it('a default value in a form is as secret as a condition', async () => {
    const question = (fieldId: string, more: object) => ({ fieldId, required: false, showIf: null, linkChoices: null, ...more });
    const { id } = await o.draft({ type: 'form', tableId: o.tasks, title: '', intro: '', thanks: '', fields: [question(o.name, {}), question(o.notes, { asked: false, defaultValue: 'Topsecret' })] });
    await o.fieldRule('bo', o.notes, 'hidden');
    expect(JSON.stringify(await o.readDraft(id, 'bo'))).not.toContain('Topsecret');
    expect(JSON.stringify(await o.readDraft(id))).toContain('Topsecret');
  });
});

describe('what was deleted', () => {
  it('stays in the draft until somebody takes it out, is told with its place, and is not published', async () => {
    const config = list(source(o.tasks, [o.name, o.notes], { filter: when(o.notes, 'isNotEmpty') }));
    const id = await o.page(config);
    await o.remove(o.tasks, o.notes);
    const { problems, ...draft } = await o.readDraft(id, 'bo');
    expect(problems.map((one) => one.path)).toEqual([['source', 'fields', 1], ['source', 'filter']]);
    const saved = await o.save(id, draft.config, 'bo');
    expect(saved.status).toBe(200);
    await refused(o.publish(saved.body, 'bo'), 'invalidValue', 'This field was deleted');
    // But nobody can put in one that is gone.
    await refused(create(config), 'invalidValue');
    const without = await o.save(id, list(source(o.tasks, [o.name])), 'bo');
    expect((await o.publish(without.body, 'bo')).status).toBe(200);
  });
  it('a page whose settings cannot be read any more says so and can be made anew', async () => {
    const id = await o.page(overview());
    o.db.prepare(`UPDATE pages SET draft = '{"type":"list"}', published = '{"type":"list"}' WHERE id = ?`).run(id);
    expect((await o.readDraft(id)).problems).toHaveLength(1);
    await refused(o.send('guest', 'GET', o.at(id)), 'notFound');
    await refused(o.publish(await o.readDraft(id)), 'invalidValue');
    expect((await o.save(id, overview())).status).toBe(200);
  });
});

describe('the list', () => {
  const pages = async (who: string): Promise<InterfaceSummary['pages']> => (await o.must(who, 'GET', o.all)).interfaces[0].pages;
  it('has the pages in their order: all for builders, with their state, and the published ones for readers', async () => {
    const [one, two] = [await o.page(overview(), 'One'), (await o.draft(list(source(o.tasks, [o.name])), 'ada', 'Two')).id];
    await o.page(overview(), 'Three');
    await o.save(one, dashboard());
    expect(await pages('bo')).toEqual([
      { id: one, name: 'One', type: 'dashboard', building: { isPublished: true, hasChanges: true } }, { id: two, name: 'Two', type: 'list', building: { isPublished: false, hasChanges: true } },
      { id: expect.any(String), name: 'Three', type: 'overview', building: { isPublished: true, hasChanges: false } },
    ]);
    expect(await pages('guest')).toEqual([{ id: one, name: 'One', type: 'overview' }, { id: expect.any(String), name: 'Three', type: 'overview' }]);
  });
  it('moves a page in front of another one or to the end, and puts a copy behind the original', async () => {
    const [one, two] = [await o.page(overview(), 'One'), await o.page(overview(), 'Two')];
    const names = async () => (await pages('ada')).map((page) => page.name);
    const { body } = await o.send('bo', 'POST', `${o.at(one)}/copy`);
    expect([body.name, body.isPublished, await names()]).toEqual(['One (copy)', false, ['One', 'One (copy)', 'Two']]);
    await o.must('bo', 'PATCH', o.at(two), { before: one });
    expect(await names()).toEqual(['Two', 'One', 'One (copy)']);
    await o.must('bo', 'PATCH', o.at(two), { before: null, name: '2' });
    expect(await names()).toEqual(['One', 'One (copy)', '2']);
    await refused(o.send('bo', 'PATCH', o.at(two), { before: NEVER.page, name: 'Lost' }), 'notFound');
    expect(await names()).toEqual(['One', 'One (copy)', '2']);
  });
  it('interfaces: only those with a role, in their order, and nothing of a base without any', async () => {
    const second = (await o.must('ada', 'POST', o.all, { name: 'Second', description: 'For later' })).id;
    await o.must('ada', 'PATCH', `${o.all}/${second}`, { before: o.portal });
    const names = async (who: string) => (await o.must(who, 'GET', o.all)).interfaces.map((one: InterfaceSummary) => one.name);
    expect(await names('bo')).toEqual(['Second', 'Portal']);
    expect(await names('guest')).toEqual(['Portal']);
    await o.role('guest', 'interface', second, 'creator');
    await refused(o.send('guest', 'PATCH', `${o.all}/${second}`, { before: NEVER.page.replace('pag', 'itf') }), 'notFound');
    await o.person('nobody', null);
    await refused(o.send('nobody', 'GET', o.all), 'notFound');
  });
  it('somebody who builds only this interface gets no further with it than through the base: nowhere', async () => {
    const id = await o.page(list(source(o.tasks, [o.name])));
    await o.add(o.tasks, { [o.name]: 'Topsecret' });
    await o.role('guest', 'interface', o.portal, 'owner');
    const draft = await o.readDraft(id, 'guest');
    expect([draft.parts, draft.publishedBy]).toEqual([[], null]);
    await refused(create(list(source(o.tasks, [o.name])), 'guest'), 'invalidValue');
    await refused(o.save(id, draft.config as PageConfig, 'guest'), 'notAllowed');
    await refused(o.publish(draft, 'guest'), 'notAllowed', 'uses a table you cannot open');
    await refused(o.send('guest', 'POST', `${o.records(o.tasks)}/query?page=${id}&draft=1`, {}), 'notFound');
  });
});
