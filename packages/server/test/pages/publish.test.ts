import { beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { dashboard, list, overview, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
/** Builds in the whole base like Ada, until something is taken away. */
beforeEach(async () => { o = await studio(); await o.person('bo', 'creator'); });

/** Ada makes the draft, so what is checked is the publishing. */
async function refusedToBo(config: object, words: string | RegExp): Promise<void> {
  const made = await o.draft(config);
  // Known before anybody tries, in the same words.
  const { publishRefusal } = await o.readDraft(made.id, 'bo');
  expect(made.publishRefusal).toBeNull();
  expect(publishRefusal).toMatch(words);
  await refused(o.publish(made, 'bo'), 'notAllowed', publishRefusal ?? '');
  expect((await o.readDraft(made.id)).isPublished).toBe(false);
  await refused(o.send('guest', 'GET', o.at(made.id)), 'notFound');
  // The same page is no problem for somebody who has all of it.
  expect((await o.publish(made)).status).toBe(200);
}

describe('publishing needs every right that the page gives', () => {
  it('works for somebody who has them, and only then readers see the page', async () => {
    const made = await o.draft(list(source(o.tasks, [{ fieldId: o.name, editable: true }], { allowCreate: true, allowDelete: true, allowComments: true })), 'bo');
    await refused(o.send('guest', 'GET', o.at(made.id)), 'notFound');
    const { status, body } = await o.publish(made, 'bo');
    expect([status, body.isPublished, body.hasChanges, body.publishedBy?.name]).toEqual([200, true, false, 'bo']);
    expect((await o.read(made.id)).name).toBe('Page');
  });
  it('seeing all its fields, also those that the page does not show', async () => {
    await o.fieldRule('bo', o.notes, 'hidden');
    await refusedToBo(list(source(o.tasks, [o.name, { fieldId: o.notes, shown: false }])), 'in the table “Tasks” you cannot see all fields of the page');
  });
  it('seeing all records: no record rule may limit whoever publishes', async () => {
    await o.recordRule('bo', o.tasks, when(o.name, 'isNotEmpty'));
    await refusedToBo(list(source(o.tasks, [o.name])), 'cannot see all records');
    await refusedToBo(dashboard({ kind: 'number', source: source(o.tasks, []), measure: { how: 'count', fieldId: null } }), 'cannot see all records');
    await refusedToBo({ type: 'form', tableId: o.tasks, title: '', intro: '', thanks: '', fields: [{ fieldId: o.name, required: false, showIf: null, linkChoices: null }] }, 'cannot see all records');
  });
  it('changing each field that the page lets others change', async () => {
    await o.fieldRule('bo', o.notes, 'readOnly');
    await refusedToBo(list(source(o.tasks, [o.name, { fieldId: o.notes, editable: true }])), 'cannot change all fields that can be changed on the page');
    expect((await o.publish(await o.draft(list(source(o.tasks, [{ fieldId: o.name, editable: true }, o.notes])), 'bo'), 'bo')).status).toBe(200);
  });
  it('creating, changing, deleting and commenting, as far as the page allows them, on each table', async () => {
    await o.role('bo', 'table', o.log, 'viewer');
    const both = (more: object, fields: Parameters<typeof source>[1] = [o.entry]) => dashboard({ kind: 'list', source: source(o.tasks, [o.name]), layout: { as: 'gallery', coverFieldId: null } }, { kind: 'list', source: source(o.log, fields, more), layout: { as: 'gallery', coverFieldId: null } });
    for (const [more, words] of [[{ allowCreate: true }, /“Log” you cannot create records$/], [{ allowDelete: true }, /cannot delete records$/], [{ allowComments: true }, /cannot write comments$/]] as const) await refusedToBo(both(more), words);
    await refusedToBo(both({}, [{ fieldId: o.entry, editable: true }]), /change records$/);
    await refusedToBo({ type: 'form', tableId: o.log, title: '', intro: '', thanks: '', fields: [{ fieldId: o.entry, required: false, showIf: null, linkChoices: null }] }, /create records$/);
    expect((await o.publish(await o.draft(both({}), 'bo'), 'bo')).status).toBe(200);
  });
  it('a button needs the right to change records', async () => {
    const automationId = await o.automation({ type: 'buttonClicked', tableId: o.log }, []);
    await o.role('bo', 'table', o.log, 'commenter');
    await refusedToBo({ type: 'record', source: source(o.log, [o.entry]), buttons: [{ id: 'go', label: 'Go', automationId }] }, /cannot change records$/);
  });
  it('the table itself', async () => {
    await o.role('bo', 'table', o.log, 'none');
    await refusedToBo(list(source(o.log, [o.entry])), /because it uses a table you cannot open$/);
  });
  it('what links and lookups show of another table, because a page shows it to people without a role there', async () => {
    const link = await o.link(o.tasks, o.log, 'Entries');
    const secret = await o.field(o.log, 'Secret', 'text');
    const lookup = await o.field(o.tasks, 'Secrets', 'lookup', { linkFieldId: link, targetFieldId: secret, filter: null });
    const words = 'cannot see everything that its links and lookups show';
    await o.fieldRule('bo', secret, 'hidden');
    await refusedToBo(list(source(o.tasks, [o.name, lookup])), words);
    await refusedToBo(list(source(o.tasks, [{ fieldId: link, linkChoices: when(secret, 'isEmpty') }])), words);
    expect((await o.publish(await o.draft(list(source(o.tasks, [link])), 'bo'), 'bo')).status).toBe(200);
    await o.recordRule('bo', o.log, when(o.entry, 'isNotEmpty'));
    await refusedToBo(list(source(o.tasks, [link])), words);
  });
});

describe('what is published is what was seen, and it works', () => {
  it('refuses a draft that somebody changed since', async () => {
    const made = await o.draft(overview());
    await o.save(made.id, { ...overview(), text: 'New' }, 'bo');
    await refused(o.publish(made), 'conflict', 'Somebody else changed this page');
    await refused(o.save(made.id, overview(), 'ada', { ifRevision: made.revision }), 'conflict');
    expect((await o.readDraft(made.id)).config).toMatchObject({ text: 'New' });
  });
  it('readers keep the published state while the draft goes on, and lose it when the page is taken back', async () => {
    const id = await o.page({ ...overview(), text: 'One' });
    const { body } = await o.save(id, { ...overview(), text: 'Two' });
    expect(body.hasChanges).toBe(true);
    expect((await o.read(id)).config).toMatchObject({ text: 'One' });
    await o.publish(body);
    expect((await o.read(id)).config).toMatchObject({ text: 'Two' });
    await o.must('ada', 'DELETE', `${o.at(id)}/publish`);
    await refused(o.send('guest', 'GET', o.at(id)), 'notFound');
    expect((await o.readDraft(id)).config).toMatchObject({ text: 'Two' });
  });
  it('tells builders what readers have, without what a rule hides from the builder', async () => {
    const secret = list(source(o.tasks, [o.name, { fieldId: o.notes, shown: false }], { filter: when(o.notes, 'is', 'Topsecret') }));
    const made = await o.draft(secret);
    expect(made.published).toBeNull();
    await o.publish(made);
    await o.save(made.id, overview());
    expect(await o.readDraft(made.id)).toMatchObject({ config: { type: 'overview' }, published: { type: 'list', source: { filter: when(o.notes, 'is', 'Topsecret') } } });
    await o.fieldRule('bo', o.notes, 'hidden');
    const seen = await o.readDraft(made.id, 'bo');
    expect(seen.published).toMatchObject({ type: 'list' });
    expect(JSON.stringify(seen)).not.toContain('Topsecret');
    await o.must('ada', 'DELETE', `${o.at(made.id)}/publish`);
    expect((await o.readDraft(made.id)).published).toBeNull();
  });
  it('says where something is missing or does not fit, and publishes nothing', async () => {
    const other = await o.automation({ type: 'recordCreated', tableId: o.tasks }, []);
    const target = await o.page(overview());
    const chart = { kind: 'chart', source: source(o.tasks, [o.status, o.name, o.hours]), measure: { how: 'count', fieldId: null }, shape: 'bar', groupBy: o.status, splitBy: null, interval: null };
    const cases: [object, string[], RegExp][] = [
      [list(source(o.tasks, [o.name]), { layout: { as: 'kanban', stackFieldId: o.name, coverFieldId: null } }), ['draft', 'layout', 'stackFieldId'], /cannot make stacks/],
      [list(source(o.tasks, [o.name]), { layout: { as: 'calendar', startFieldId: o.name, endFieldId: null } }), ['draft', 'layout', 'startFieldId'], /date field/],
      [list(source(o.tasks, [o.name]), { color: { by: 'option', fieldId: o.name } }), ['draft', 'color'], /single select/],
      [list(source(o.tasks, [o.hours], { filter: when(o.hours, 'contains', 'x') })), ['draft', 'source', 'filter'], /./],
      [list(source(o.tasks, [o.name], { detailPageId: target })), ['draft', 'source', 'detailPageId'], /same table/],
      [list(source(o.tasks, [o.name]), { buttons: [{ id: 'a', label: 'Go', automationId: other }] }), ['draft', 'buttons', '0', 'automationId'], /does not begin with a button/],
      [dashboard({ ...chart, measure: { how: 'sum', fieldId: o.name } }), ['draft', 'items', '0', 'measure', 'fieldId'], /cannot be measured/],
      [dashboard({ ...chart, interval: 'month' }), ['draft', 'items', '0', 'interval'], /Only dates/],
      [list(source(o.tasks, [{ fieldId: o.name, linkChoices: when(o.name, 'isEmpty') }])), ['draft', 'source', 'fields', '0', 'linkChoices'], /link field/],
    ].map(([config, path, words]) => [config as object, path as string[], words as RegExp]);
    for (const [config, path, words] of cases) {
      const made = await o.send('ada', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: config });
      if (made.status !== 200) { expect([made.body.error.path.map(String), made.body.error.message]).toEqual([path, expect.stringMatching(/cannot see/)]); continue; }
      expect(made.body.problems.map((one: { path: unknown[] }) => ['draft', ...one.path.map(String)])).toEqual([path]);
      const { code, body } = await o.publish(made.body);
      expect([code, body.error.path.map(String), body.error.message]).toEqual(['invalidValue', path, expect.stringMatching(words)]);
    }
  });
  it('a page of the same table that shows a record can open from a list', async () => {
    const record = await o.page({ type: 'record', source: source(o.tasks, [o.name]), buttons: [] });
    const id = await o.page(list(source(o.tasks, [o.name], { detailPageId: record })));
    expect((await o.read(id)).config).toMatchObject({ source: { detailPageId: record } });
    await o.must('ada', 'DELETE', `${o.at(record)}/publish`);
    expect((await o.read(id)).config).toMatchObject({ source: { detailPageId: null } });
  });
});

describe('from the trash', () => {
  const back = async (who: string, id: string) => (await o.restore(who, id)).warnings;
  it('a page and an interface come back as they were, and are listed for those who can bring them back', async () => {
    const id = await o.page(list(source(o.tasks, [o.name])), 'Plan');
    await o.must('bo', 'DELETE', o.at(id));
    await refused(o.send('guest', 'GET', o.at(id)), 'notFound');
    const kinds = async (who: string) => (await o.must(who, 'GET', `${o.inBase}/trash`)).items.map((item: { kind: string; name: string; tableId: null }) => [item.kind, item.name, item.tableId]);
    expect(await kinds('bo')).toEqual([['page', 'Plan', null]]);
    await o.person('ed', 'editor');
    expect(await kinds('ed')).toEqual([]);
    await refused(o.send('ed', 'POST', `${o.inBase}/trash/restore`, { id }), 'notFound');
    await refused(o.send('guest', 'POST', `${o.inBase}/trash/restore`, { id }), 'notFound');
    expect(await back('bo', id)).toEqual([]);
    expect((await o.read(id)).name).toBe('Plan');

    await o.must('bo', 'DELETE', o.inPortal);
    await refused(o.send('guest', 'GET', o.at(id)), 'notFound');
    await refused(o.send('ada', 'GET', `${o.at(id)}/draft`), 'notFound');
    expect(await kinds('bo')).toEqual([['interface', 'Portal', null]]);
    await refused(o.send('ed', 'POST', `${o.inBase}/trash/restore`, { id: o.portal }), 'notFound');
    expect(await back('bo', o.portal)).toEqual([]);
    expect((await o.read(id)).name).toBe('Plan');
  });
  it('unpublished, if whoever brings them back could not publish them', async () => {
    const ids: Id<'page'>[] = [await o.page(list(source(o.tasks, [o.notes])), 'Notes'), await o.page(list(source(o.tasks, [o.name])), 'Names')];
    await o.fieldRule('bo', o.notes, 'hidden');
    await o.must('ada', 'DELETE', o.at(ids[0] ?? ''));
    expect(await back('bo', ids[0] ?? '')).toEqual([expect.stringContaining('came back unpublished')]);
    await refused(o.send('guest', 'GET', o.at(ids[0] ?? '')), 'notFound');
    await o.publish(await o.readDraft(ids[0] ?? ''));
    await o.must('ada', 'DELETE', o.inPortal);
    expect(await back('bo', o.portal)).toEqual([expect.stringContaining('A page came back unpublished')]);
    expect((await o.must('guest', 'GET', o.all)).interfaces[0].pages.map((page: { name: string }) => page.name)).toEqual(['Names']);
  });
});
