import { beforeAll, describe, expect, it } from 'vitest';
import type { Id, ViewDescription } from '@toastable/shared';
import { list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

/** "Show only if" of a field: what the browser works out itself, and what the server says because the person can't see a field in it. */
let o: Studio;
let open: Id<'record'>;
let done: Id<'record'>;
let state: Id<'field'>;
let reason: Id<'field'>;
beforeAll(async () => {
  o = await studio();
  state = await o.field(o.tasks, 'State', 'text');
  reason = await o.field(o.tasks, 'Reason', 'text');
  open = await o.add(o.tasks, { [o.name]: 'Roof', [state]: 'open', [reason]: 'rain' });
  done = await o.add(o.tasks, { [o.name]: 'Door', [state]: 'done', [reason]: 'none' });
}, 60_000);
const isOpen = () => when(state, 'is', 'open');
const page = (stateShown = true) => o.page(list(source(o.tasks, [o.name, { fieldId: state, shown: stateShown }, { fieldId: reason, showIf: isOpen() } as never])));
const asked = async (pageId: string, record = open, more = '', who = 'guest') => (await o.send(who, 'GET', `${o.records(o.tasks)}/${record}?page=${pageId}${more}`)).body;
const conditionOf = (config: unknown) => (config as { source: { fields: { fieldId: string; showIf?: unknown }[] } }).source.fields.find(({ fieldId }) => fieldId === reason)?.showIf;

describe('on a page', () => {
  it('goes to whoever sees every field in it, and the value is sent all the same', async () => {
    const id = await page();
    expect(conditionOf((await o.read(id)).config)).toEqual(isOpen());
    expect(await asked(id, done)).not.toHaveProperty('hides');
    expect((await asked(id, done)).fields[reason]).toBe('none');
  });
  it('is kept back with a field that the page doesn\'t show, and each record says what it comes to', async () => {
    const id = await page(false);
    const read = await o.read(id);
    expect(conditionOf(read.config)).toEqual({ match: 'all', items: [] });
    expect(JSON.stringify(read)).not.toContain(state);
    expect([(await asked(id, open)).hides, (await asked(id, done)).hides]).toEqual([[], [reason]]);
    const { records } = await o.must('guest', 'POST', `${o.records(o.tasks)}/query?page=${id}`, {});
    expect(records.map((one: { hides: string[] }) => one.hides)).toEqual([[], [reason]]);
  });
  it('is kept back from somebody from whom a rule hides the field, and works for them', async () => {
    const id = await page();
    await o.person('late', null);
    await o.role('late', 'interface', o.portal, 'viewer');
    await o.fieldRule('late', state, 'hidden');
    expect(conditionOf((await o.read(id, 'late')).config)).toEqual({ match: 'all', items: [] });
    expect((await asked(id, done, '', 'late')).hides).toEqual([reason]);
    expect(await asked(id, done)).not.toHaveProperty('hides');
  });
  it('works in a draft with what the person has', async () => {
    const { id } = await o.draft(list(source(o.tasks, [o.name, { fieldId: state, shown: false }, { fieldId: reason, showIf: isOpen() } as never])));
    expect((await asked(id, done, '&draft=1', 'ada')).hides).toEqual([reason]);
  });
  it('needs its fields in the list, and something to compare', async () => {
    const wrong = (showIf: object) => o.send('ada', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: list(source(o.tasks, [o.name, { fieldId: reason, showIf } as never])) });
    expect((await wrong(isOpen())).body.error.message).toContain('is used but not in the list of fields');
    expect((await wrong({ match: 'all', items: [] })).status).toBe(400);
  });
  it('is only for places where a record opens', async () => {
    const item = { kind: 'number', title: 'How many', width: 3, height: 'low', measure: { how: 'count', fieldId: null }, source: source(o.tasks, [state, { fieldId: reason, showIf: isOpen() } as never]) };
    const { status, body } = await o.send('ada', 'POST', `${o.inPortal}/pages`, { name: 'Page', draft: { type: 'dashboard', items: [item] } });
    expect([status, body.error.message]).toEqual([400, expect.stringContaining('Only where a page shows records')]);
  });
  it('hides nothing any more when its field is gone, says so to builders, and counts as a use', async () => {
    const town = await o.field(o.tasks, 'Town', 'text');
    const id = await o.page(list(source(o.tasks, [o.name, { fieldId: town, shown: false }, { fieldId: reason, showIf: when(town, 'isNotEmpty') } as never])), 'Towns');
    expect((await asked(id, open)).hides).toEqual([reason]);
    const uses = await o.must('ada', 'GET', `${o.inBase}/fields/${town}/dependencies`);
    expect(JSON.stringify(uses)).toContain('"showing"');
    await o.remove(o.tasks, town);
    expect((await asked(id, open)).hides ?? []).toEqual([]);
    expect(conditionOf((await o.read(id)).config)).toBeUndefined();
    expect((await o.readDraft(id)).problems.map(({ path }) => path.join('.'))).toContain('source.fields.2.showIf');
  });
});

describe('in a view of the base', () => {
  const inTable = () => `${o.inBase}/tables/${o.tasks}`;
  const config = (more: object = {}) => ({ type: 'grid', filter: null, sort: [], color: null, group: [], rowHeight: 'short', fields: [{ fieldId: o.name, hidden: false }, { fieldId: reason, hidden: false, showIf: isOpen() }], ...more });
  const make = async (more: object = {}): Promise<string> => (await o.must('ada', 'POST', `${inTable()}/views`, { name: 'Calls', config: config(more) })).id;
  const viewOf = async (id: string, who: string): Promise<ViewDescription> => {
    const { tables } = await o.must(who, 'GET', o.inBase) as { tables: { id: string; views: ViewDescription[] }[] };
    const view = tables.find((table) => table.id === o.tasks)?.views.find((one) => one.id === id);
    if (!view) throw new Error('No such view');
    return view;
  };
  const shownIf = ({ config: now }: ViewDescription) => (now?.type === 'grid' ? now.fields.find(({ fieldId }) => fieldId === reason)?.showIf : null);
  const hidden = (view: string, record: string, who = 'bea') => o.send(who, 'GET', `${inTable()}/views/${view}/hidden/${record}`);
  beforeAll(async () => { await o.person('bea', 'creator'); await o.person('carl', 'creator'); await o.fieldRule('bea', state, 'hidden'); }, 60_000);

  it('is one of the settings, and changes nothing about which records are there', async () => {
    const id = await make();
    const view = await viewOf(id, 'carl');
    expect([view.state, shownIf(view)]).toEqual(['complete', isOpen()]);
    expect((await o.must('carl', 'POST', `${o.records(o.tasks)}/list`, { viewId: id })).head.count).toBe(2);
  });
  it('without a right to the field comes without the condition, can\'t be changed, and the server decides', async () => {
    const id = await make();
    const view = await viewOf(id, 'bea');
    expect([view.state, shownIf(view)]).toEqual(['partial', { match: 'all', items: [] }]);
    expect((await hidden(id, open)).body).toEqual({ fieldIds: [] });
    expect((await hidden(id, done)).body).toEqual({ fieldIds: [reason] });
    const { status, body } = await o.send('bea', 'PUT', `${inTable()}/views/${id}`, { name: 'Mine' });
    expect([status, body.error.message]).toEqual([403, expect.stringContaining('uses a field you cannot see')]);
  });
  it('tells nothing about a view, a record or a table that the person doesn\'t have', async () => {
    const id = await make({ filter: when(state, 'is', 'open') });
    expect((await viewOf(id, 'bea')).state).toBe('blocked');
    expect((await hidden(id, done)).status).toBe(404);
    const own = await make();
    expect((await hidden(own, 'recAAAAAAAAAAAAAA')).status).toBe(404);
    expect((await hidden(own, done, 'guest')).status).toBe(404);
    // Whoever sees the field works it out from what is on the screen.
    expect((await hidden(own, done, 'carl')).body).toEqual({ fieldIds: [] });
  });
  it('takes no condition with a field of another table, and none without a comparison', async () => {
    const wrong = async (showIf: object) => (await o.send('ada', 'POST', `${inTable()}/views`, { name: 'Wrong', config: config({ fields: [{ fieldId: reason, hidden: false, showIf }] }) })).status;
    expect(await wrong({ match: 'all', items: [] })).toBe(400);
    expect(await wrong(when('fldAAAAAAAAAAAAAA' as Id<'field'>, 'isEmpty'))).toBeGreaterThanOrEqual(400);
  });
  it('is gone for everybody once its field is', async () => {
    const town = await o.field(o.tasks, 'Village', 'text');
    const id = await make({ fields: [{ fieldId: reason, hidden: false, showIf: when(town, 'isNotEmpty') }] });
    await o.remove(o.tasks, town);
    const view = await viewOf(id, 'carl');
    expect([view.state, shownIf(view)]).toEqual(['complete', undefined]);
  });
});
