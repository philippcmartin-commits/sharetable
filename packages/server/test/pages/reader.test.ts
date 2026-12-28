import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FieldDescription, Id, PagePart } from '@sharetable/shared';
import { create as step, say } from '../automations/running.ts';
import { dashboard, list, overview, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

let o: Studio;
beforeEach(async () => { o = await studio(); });
const fields = (parts: readonly PagePart[]) => parts.map(({ item, table }) => [item, table.fields.map((field) => [field.name, field.access])]);
const chart = (more: object = {}) => ({ kind: 'chart', source: source(o.tasks, [o.status, { fieldId: o.hours, shown: false }]), measure: { how: 'sum', fieldId: o.hours }, shape: 'bar', groupBy: o.status, splitBy: null, interval: null, ...more });

describe('what a reader gets of a page', () => {
  it('what the values of a lookup look like, and nothing else about the field behind it', async () => {
    const [entries, price, stage] = [await o.link(o.tasks, o.log, 'Entries'), await o.field(o.log, 'Secret price', 'currency', { precision: 2, symbol: '€' }), await o.field(o.log, 'Secret stage', 'singleSelect', { options: [{ id: newId('option'), name: 'Early', color: 'red' }] })];
    const twice = await o.field(o.log, 'Secret double', 'formula', { formula: '{Secret price} * 2', format: { type: 'currency', options: { precision: 0, symbol: '$' } } });
    const lookups: Id<'field'>[] = [];
    for (const [index, targetFieldId] of [price, stage, twice].entries()) lookups.push(await o.field(o.tasks, `Lookup ${index}`, 'lookup', { linkFieldId: entries, targetFieldId, filter: null }));
    const { parts } = await o.read(await o.page(list(source(o.tasks, [o.name, ...lookups]))));
    expect(parts[0]?.table.fields.slice(1).map(({ shows }) => shows && [shows.type, shows.options])).toMatchObject([
      ['currency', { precision: 2, symbol: '€' }], ['singleSelect', { options: [{ name: 'Early' }] }], ['currency', { precision: 0, symbol: '$' }],
    ]);
    expect(JSON.stringify(parts)).not.toMatch(/Secret/);
    // In the base the field itself is there, unless a rule hides it. Then its options aren't told either.
    const inBase = async (who: string) => (await o.must(who, 'GET', o.inBase)).tables.flatMap(({ fields: all }: { fields: FieldDescription[] }) => all).filter(({ id }: FieldDescription) => lookups.includes(id));
    expect((await inBase('ada')).map(({ shows }: FieldDescription) => shows)).toEqual([undefined, undefined, undefined]);
    await o.person('ben', 'viewer');
    await o.fieldRule('ben', stage, 'hidden');
    expect((await inBase('ben')).map(({ shows }: FieldDescription) => shows && [shows.type, shows.options])).toMatchObject([undefined, ['singleSelect', { options: [] }], undefined]);
  });
  it('the fields of the page and no word about the base, the table or a field that is not shown', async () => {
    const config = list(source(o.tasks, [{ fieldId: o.name, editable: true }, { fieldId: o.notes, shown: false }], {
      filter: { match: 'all', items: [when(o.notes, 'is', 'Topsecret').items[0], when(o.name, 'isNotEmpty').items[0]] }, sort: [{ fieldId: o.notes, direction: 'asc' }, { fieldId: o.name, direction: 'desc' }], allowCreate: true,
    }), { color: { by: 'conditions', rules: [{ filter: when(o.notes, 'is', 'Topsecret'), color: 'red' }, { filter: when(o.name, 'is', 'x'), color: 'blue' }] }, userFilters: [o.name] });
    const id = await o.page(config, 'My tasks');
    const page = await o.read(id);
    const text = JSON.stringify(page);
    for (const secret of ['Topsecret', 'Tasks', 'Work', 'Notes', o.notes, o.workspaceId]) expect(text, secret).not.toContain(secret);
    expect(page.config).toMatchObject({
      source: { fields: [{ fieldId: o.name, editable: false }], filter: when(o.name, 'isNotEmpty'), sort: [{ fieldId: o.name }], allowCreate: false },
      color: { rules: [{ color: 'blue' }] }, userFilters: [o.name],
    });
    expect(page.parts).toMatchObject([{ item: null, unseen: [], table: { id: o.tasks, name: 'My tasks', description: '', permissions: ['record.read'], primaryFieldId: o.name, views: [] } }]);
    expect(fields(page.parts)).toEqual([[null, [['Name', 'readOnly']]]]);
    expect([page.problems, page.timeZone]).toEqual([[], 'Europe/Berlin']);
    // With the role on the interface comes what the page allows, and not more than that.
    await o.role('guest', 'interface', o.portal, 'owner');
    const more = await o.read(id);
    expect(more.config).toMatchObject({ source: { fields: [{ editable: true }], allowCreate: true, allowDelete: false, allowComments: false } });
    expect(more.parts[0]?.table.permissions).toEqual(['record.read', 'record.create', 'record.update', 'export']);
  });
  it('whoever has the table in the base reads its real name', async () => {
    const id = await o.page(list(source(o.tasks, [o.name])), 'My tasks');
    await o.person('ed', 'editor');
    expect((await o.read(id, 'ed')).parts[0]?.table).toMatchObject({ name: 'Tasks', description: '', views: [] });
  });
  it('a rule hides a field here too, with everything that is built on it', async () => {
    const files = await o.field(o.tasks, 'Files', 'attachment');
    const day = await o.field(o.tasks, 'Day', 'date', { format: 'iso' });
    const all = [o.name, o.status, files, day, o.hours];
    const pages = {
      kanban: await o.page(list(source(o.tasks, all), { layout: { as: 'kanban', stackFieldId: o.status, coverFieldId: files }, color: { by: 'option', fieldId: o.status } })),
      calendar: await o.page(list(source(o.tasks, all), { layout: { as: 'calendar', startFieldId: day, endFieldId: day } })),
      grid: await o.page(list(source(o.tasks, all), { layout: { as: 'grid', group: [{ fieldId: o.status, direction: 'asc' }], rowHeight: 'tall' }, userFilters: [o.status, o.name] })),
      charts: await o.page(dashboard(chart(), chart({ groupBy: o.name, source: source(o.tasks, [o.name, o.hours]) }))),
    };
    expect((await o.read(pages.kanban)).config).toMatchObject({ layout: { as: 'kanban', stackFieldId: o.status, coverFieldId: files } });
    for (const fieldId of [o.status, files, day]) await o.fieldRule('guest', fieldId, 'hidden');
    const plain = { as: 'grid', group: [], rowHeight: 'short' };
    expect((await o.read(pages.kanban)).config).toMatchObject({ layout: plain, color: null });
    expect((await o.read(pages.calendar)).config).toMatchObject({ layout: plain });
    expect((await o.read(pages.grid)).config).toMatchObject({ layout: { ...plain, rowHeight: 'tall' }, userFilters: [o.name] });
    const { config, parts, problems } = await o.read(pages.charts);
    expect(config).toMatchObject({ items: [{ kind: 'text', title: 'Item', width: 6, text: '' }, { kind: 'chart' }] });
    expect(fields(parts)).toEqual([[1, [['Name', 'readOnly'], ['Hours', 'readOnly']]]]);
    expect(problems).toEqual([{ path: ['items', 0], message: expect.any(String) }]);
    for (const id of Object.values(pages)) expect(JSON.stringify(await o.read(id))).not.toMatch(new RegExp(`${o.status}|${files}|${day}`));
  });
  it('each place of a dashboard has its own fields and its own rights', async () => {
    await o.role('guest', 'interface', o.portal, 'editor');
    const gallery = { layout: { as: 'gallery', coverFieldId: null } };
    const id = await o.page(dashboard({ kind: 'text', text: 'Hello' }, { kind: 'list', ...gallery, source: source(o.tasks, [{ fieldId: o.name, editable: true }]) }, { kind: 'list', ...gallery, source: source(o.tasks, [o.name, o.notes], { allowDelete: true }) }, chart()));
    const { parts } = await o.read(id);
    expect(fields(parts)).toEqual([[1, [['Name', 'editable']]], [2, [['Name', 'readOnly'], ['Notes', 'readOnly']]], [3, [['Status', 'readOnly'], ['Hours', 'readOnly']]]]);
    expect(parts.map((part) => part.table.permissions)).toEqual([['record.read', 'record.update'], ['record.read', 'record.delete'], ['record.read']]);
  });
  it('of what a chart measures without showing it, how a value looks and not where it comes from', async () => {
    const link = await o.link(o.tasks, o.log, 'Entries');
    const costs = await o.field(o.tasks, 'Costs', 'formula', { formula: '{Hours} * 125', format: { type: 'currency', options: { precision: 2, symbol: '€' } } });
    const plain = await o.field(o.tasks, 'Plain', 'formula', { formula: '{Hours} * 3' });
    const amount = await o.field(o.tasks, 'Amount', 'count', { linkFieldId: link, filter: null });
    const texts = await o.field(o.tasks, 'Texts', 'lookup', { linkFieldId: link, targetFieldId: o.entry, filter: null });
    const by = (fieldId: typeof costs, more: Parameters<typeof source>[1] = []) => chart({ measure: { how: 'sum', fieldId }, groupBy: texts, source: source(o.tasks, [{ fieldId: texts, shown: false }, { fieldId, shown: false }, ...more]) });
    const { parts, config } = await o.read(await o.page(dashboard(by(costs, [{ fieldId: o.notes, shown: false }]), by(plain), by(amount))));
    expect(parts.map(({ table }) => table.fields.map(({ name, type, options, access }) => [name, type, options, access]))).toEqual([
      ['Costs', 'currency', { precision: 2, symbol: '€' }], ['Plain', 'formula', { formula: '', result: 'number', timeZone: 'Europe/Berlin' }], ['Amount', 'number', { precision: 0, allowNegative: false }],
    ].map((one) => [[...one, 'readOnly'], ['Texts', 'text', {}, 'readOnly']]));
    expect(config).toMatchObject({ items: [{ source: { fields: [] } }, {}, {}] });
    expect(JSON.stringify([parts, config])).not.toMatch(new RegExp(`Notes|${[o.notes, o.hours, o.entry, link, o.log].join('|')}|125`));
  });
  it('that something is missing, in one sentence without its name', async () => {
    const id = await o.page(list(source(o.tasks, [o.name, o.notes], { filter: when(o.notes, 'isNot', 'Topsecret') })));
    const both = await o.page(dashboard(chart(), chart({ groupBy: o.notes, source: source(o.tasks, [o.notes, o.hours]) })));
    await o.add(o.tasks, { [o.name]: 'House' });
    expect((await o.must('guest', 'POST', `${o.records(o.tasks)}/query?page=${id}`, {})).records).toHaveLength(1);
    await o.remove(o.tasks, o.notes);
    const page = await o.read(id);
    expect([page.config, page.problems]).toMatchObject([{ source: { filter: null } }, [{ path: [] }]]);
    expect(JSON.stringify([page, await o.read(both)])).not.toMatch(new RegExp(`Topsecret|Notes|${o.notes}`));
    expect((await o.read(both)).problems.map((one) => one.path)).toEqual([['items', 1]]);
    // What compared with the field matches nothing now. It never becomes wider.
    expect((await o.must('guest', 'POST', `${o.records(o.tasks)}/query?page=${id}`, {})).records).toEqual([]);
    await o.must('ada', 'DELETE', `${o.inBase}/tables/${o.tasks}`);
    expect(await o.read(id)).toMatchObject({ parts: [], problems: [{ path: [] }], config: { source: { fields: [] } } });
  });
  it('only links to published pages and buttons that start something', async () => {
    const other = await o.page(overview());
    const id = await o.page(overview(other));
    expect((await o.read(id)).config).toMatchObject({ pageIds: [other] });
    await o.must('ada', 'DELETE', `${o.at(other)}/publish`);
    expect((await o.read(id)).config).toMatchObject({ pageIds: [] });

    const automationId = await o.automation({ type: 'buttonClicked', tableId: o.tasks }, [step(o.log, { [o.entry]: say('x') })]);
    const button = { id: 'go', label: 'Go', automationId };
    const withButton = await o.page({ type: 'record', source: source(o.tasks, [o.name]), buttons: [button] });
    expect((await o.read(withButton)).config).toMatchObject({ buttons: [button] });
    await o.must('ada', 'POST', `${o.inBase}/automations/${automationId}/state`, { on: false });
    expect(await o.read(withButton)).toMatchObject({ config: { buttons: [] }, problems: [] });
  });
  it('of a form nothing but its frame, because the form itself says what it asks', async () => {
    const question = (fieldId: string, more: object) => ({ fieldId, required: false, showIf: null, linkChoices: null, ...more });
    const id = await o.page({ type: 'form', tableId: o.tasks, title: 'Ask', intro: '', thanks: '', fields: [question(o.name, {}), question(o.notes, { asked: false, defaultValue: 'Topsecret' })] });
    const page = await o.read(id);
    expect(page).toMatchObject({ config: { type: 'form', title: 'Ask', fields: [] }, parts: [], problems: [] });
    expect(JSON.stringify(page)).not.toMatch(new RegExp(`Topsecret|${o.notes}`));
  });
  it('that there are records to choose from, not which condition says so', async () => {
    await o.role('guest', 'interface', o.portal, 'editor');
    const link = await o.link(o.tasks, o.log, 'Entries');
    const id = await o.page(list(source(o.tasks, [{ fieldId: link, editable: true, linkChoices: when(o.entry, 'is', 'Topsecret') }, { fieldId: o.name, editable: true }])));
    const page = await o.read(id);
    expect(page.config).toMatchObject({ source: { fields: [{ linkChoices: { items: [] } }, { linkChoices: null }] } });
    expect(JSON.stringify(page)).not.toMatch(new RegExp(`Topsecret|${o.entry}|Log`));
  });
});

it('a builder gets everything of the draft, with the fields that the page only works with', async () => {
  const config = dashboard(chart());
  const id = (await o.draft(config)).id;
  const draft = await o.readDraft(id);
  expect(draft.config).toMatchObject(config);
  expect(draft).toMatchObject({ parts: [{ item: 0, unseen: [o.hours], table: { name: 'Tasks' } }], problems: [], revision: '1', isPublished: false, publishedAt: null, publishedBy: null });
});
