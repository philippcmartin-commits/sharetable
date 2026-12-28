import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import * as structure from '../../src/data/structure/index.ts';
import { purgeTrash } from '../../src/data/structure/purge.ts';
import { TRASH_LIST } from '../../src/data/structure/trash.ts';
import { is } from '../access/world.ts';
import { input, view, workshop } from './workshop.ts';

type FieldId = Id<'field'>; type RecordId = Id<'record'>;
function office() {
  const w = workshop();
  const clients = w.table('Clients', input('Name', 'text'), input('Rate', 'number', { precision: 0 }));
  const projects = w.table('Projects', input('Title', 'text'), input('Client', 'link', { tableId: clients.id, single: true }));
  const [name, rate] = clients.fieldIds as [FieldId, FieldId];
  const [title, client] = projects.fieldIds as [FieldId, FieldId];
  const back = w.fieldNamed(clients.id, 'Projects').id;
  const acme = w.add(clients.id, { [name]: 'Acme', [rate]: 5 });
  const bolt = w.add(clients.id, { [name]: 'Bolt', [rate]: 7 });
  const site = w.add(projects.id, { [title]: 'Site', [client]: [acme] });
  const rates = w.field(projects.id, input('Rate', 'rollup', { linkFieldId: client, targetFieldId: rate, filter: null, formula: 'SUM(values)' })).id;
  const list = (who?: Id<'user'>) => structure.listTrash(w.context, w.as(who), w.base.id);
  const restore = (id: string | Id<'record'>[], who?: Id<'user'>) => structure.restore(w.context, w.as(who), w.base.id, id);
  const person = (role: string): Id<'user'> => { const id = w.user(); w.grant(id, w.base, role as 'owner'); return id; };
  return { ...w, clients: clients.id, projects: projects.id, name, rate, title, client, back, acme, bolt, site, rates, list, restore, person };
}

describe('tables in the trash', () => {
  it('take links and results with them and bring them back', () => {
    const o = office();
    structure.removeTable(o.context, o.as(), o.base.id, o.clients);
    expect([o.cell(o.projects, o.site, o.client), o.wrong()]).toEqual([null, []]);
    expect(o.list().map((item) => [item.kind, item.name])).toEqual([['table', 'Clients']]);
    o.table('clients');
    expect(o.restore(o.clients)).toMatchObject({ name: 'Clients 2' });
    expect([o.cell(o.projects, o.site, o.client), o.cell(o.projects, o.site, o.rates), o.wrong()]).toEqual([[o.acme], 5, []]);
    expect(o.list()).toEqual([]);
  });
  it('are only listed and restored by people who could delete them', () => {
    const o = office();
    structure.removeTable(o.context, o.as(), o.base.id, o.clients);
    const [editor, creator] = [o.person('editor'), o.person('creator')];
    expect([o.list(editor), o.list(creator).length]).toEqual([[], 1]);
    expect(() => o.restore(o.clients, editor)).toThrow(/does not exist, or/);
    o.restore(o.clients, creator);
  });
});

describe('fields in the trash', () => {
  it('come back with their values, their other side and results that need them', () => {
    const o = office();
    o.removeField(o.clients, o.back);
    expect(o.cell(o.projects, o.site, o.rates)).toMatchObject({ error: expect.anything() });
    expect(o.list().map((item) => item.id)).toEqual([o.client]);
    o.restore(o.client);
    expect([o.cell(o.projects, o.site, o.client), o.cell(o.clients, o.acme, o.back), o.cell(o.projects, o.site, o.rates), o.wrong()]).toEqual([[o.acme], [o.site], 5, []]);
  });
  it('need rights on both tables of a link', () => {
    const o = office();
    const builder = o.person('viewer');
    o.grant(builder, { level: 'table', id: o.projects }, 'creator');
    o.removeField(o.projects, o.client);
    expect(() => o.restore(o.client, builder)).toThrow(/does not exist, or/);
    o.restore(o.client);
  });
  it('get another name if theirs is taken', () => {
    const o = office();
    o.removeField(o.clients, o.rate);
    o.field(o.clients, input('Rate', 'text'));
    expect(o.restore(o.rate).name).toBe('Rate 2');
    expect(o.cell(o.clients, o.acme, o.rate)).toBe(5);
  });
  it('keep one link where only one is allowed', () => {
    const o = office();
    o.change(o.clients, o.back, input('Projects', 'link', { tableId: o.projects, single: true }));
    const app = o.add(o.projects, { [o.title]: 'App' });
    o.remove(o.projects, o.site);
    o.set(o.projects, app, { [o.client]: [o.acme] });
    o.removeField(o.projects, o.client);
    // Without the field nothing notices that the place is taken.
    o.restore(o.site);
    o.restore(o.client);
    expect((o.cell(o.clients, o.acme, o.back) as RecordId[]).length).toBe(1);
    expect(o.wrong()).toEqual([]);
  });
  it('with a rule need someone who manages access', () => {
    const o = office();
    const creator = o.person('creator');
    o.fieldRule(o.person('viewer'), o.rate, 'hidden');
    o.removeField(o.clients, o.rate);
    expect(o.list(creator)).toEqual([]);
    expect(() => o.restore(o.rate, creator)).toThrow(/does not exist, or/);
    o.restore(o.rate);
  });
  it('that a record rule reads need someone who manages access', () => {
    const o = office();
    o.recordRule(o.person('viewer'), { id: o.clients }, is(o.rate, 5));
    o.removeField(o.clients, o.rate);
    expect(() => o.restore(o.rate, o.person('creator'))).toThrow(/access rule/);
    expect(o.schema().fields.has(o.rate)).toBe(false);
  });
});

describe('records and views in the trash', () => {
  it('list only records the person may see, with names they may read', () => {
    const o = office();
    const [some, nameless, viewer] = [o.person('editor'), o.person('editor'), o.person('viewer')];
    o.recordRule(some, { id: o.clients }, is(o.rate, 7));
    o.fieldRule(nameless, o.name, 'hidden');
    o.remove(o.clients, o.acme, o.bolt);
    const names = (who?: Id<'user'>) => o.list(who).map((item) => item.name).sort();
    expect([names(), names(some), names(nameless), names(viewer)]).toEqual([['Acme', 'Bolt'], ['Bolt'], ['', ''], []]);
    expect(() => o.restore(o.acme, some)).toThrow();
    expect(() => o.restore(o.bolt, viewer)).toThrow();
    o.restore(o.bolt, some);
    expect(names()).toEqual(['Acme']);
  });
  it('come back several at once, all or none, and the refusal names the one that is not there', () => {
    const o = office();
    const some = o.person('editor');
    o.recordRule(some, { id: o.clients }, is(o.rate, 7));
    const coda = o.add(o.clients, { [o.name]: 'Coda', [o.rate]: 7 });
    o.remove(o.clients, o.acme, o.bolt, coda);
    o.remove(o.projects, o.site);
    const path = (ids: RecordId[], who?: Id<'user'>) => { try { o.restore(ids, who); return 'restored'; } catch (error) { return (error as { path?: unknown }).path; } };
    // Acme is out of sight for this person, and the project is in another table.
    expect([path([o.bolt, o.acme], some), path([o.bolt, o.site]), path([o.site, o.bolt], some), o.list().length]).toEqual([['ids', 1], ['ids', 1], ['ids', 1], 4]);
    expect([path([o.bolt, coda], some), path([o.bolt, coda]), path([o.bolt, o.acme])]).toEqual(['restored', ['ids', 0], ['ids', 0]]);
    expect(path([o.acme])).toBe('restored');
    expect([o.list().map((item) => item.kind), o.wrong()]).toEqual([['record'], []]);
  });
  it('list the records of someone who sees few of them, however many others are newer', () => {
    const o = office();
    const some = o.person('editor');
    o.recordRule(some, { id: o.clients }, is(o.rate, 7));
    o.remove(o.clients, o.bolt);
    o.clock.ms += 1000;
    o.remove(o.clients, ...Array.from({ length: TRASH_LIST + 1 }, () => o.add(o.clients, { [o.rate]: 1 })));
    expect([o.list(some).map((item) => item.name), o.list().length]).toEqual([['Bolt'], TRASH_LIST]);
  });
  it('bring views back to those who could delete them', () => {
    const o = office();
    const place = { baseId: o.base.id, tableId: o.clients };
    const viewer = o.person('viewer');
    const shared = structure.createView(o.context, o.as(), place, view()).id;
    const mine = structure.createView(o.context, o.as(viewer), place, view({}, { personal: true })).id;
    structure.removeView(o.context, o.as(), place, shared);
    structure.removeView(o.context, o.as(viewer), place, mine);
    expect([o.list().map((item) => item.id), o.list(viewer).map((item) => item.id)]).toEqual([[shared], [mine]]);
    expect(() => o.restore(shared, viewer)).toThrow(/does not exist, or/);
    expect(() => o.restore(mine)).toThrow(/does not exist, or/);
    o.restore(mine, viewer);
  });
});

describe('bases and workspaces', () => {
  it('disappear for everyone and come back complete', () => {
    const o = office();
    const viewer = o.person('viewer');
    const places = (who?: Id<'user'>) => structure.listTrashedPlaces(o.context, o.as(who)).map((place) => place.id);
    structure.removeBase(o.context, o.as(), o.base.id);
    expect(() => structure.readBase(o.context, o.as(), o.base.id)).toThrow(/does not exist, or/);
    expect([places(), places(viewer), structure.listWorkspaces(o.context, o.as())[0]?.bases]).toEqual([[o.base.id], [], []]);
    expect(() => structure.restorePlace(o.context, o.as(viewer), o.base.id)).toThrow(/does not exist, or/);
    structure.restorePlace(o.context, o.as(), o.base.id);
    expect([structure.readBase(o.context, o.as(viewer), o.base.id).tables.length, o.wrong()]).toEqual([2, []]);

    structure.removeWorkspace(o.context, o.as(), o.ws.id);
    expect([structure.listWorkspaces(o.context, o.as()), places()]).toEqual([[], [o.ws.id]]);
    expect(() => structure.readBase(o.context, o.as(viewer), o.base.id)).toThrow(/does not exist, or/);
    structure.restorePlace(o.context, o.as(), o.ws.id);
    expect([o.cell(o.projects, o.site, o.rates), o.wrong()]).toEqual([5, []]);
  });
  it('come back with results of today, also several bases with their workspace', () => {
    const o = office();
    const today = o.field(o.clients, input('Today', 'formula', { formula: 'DATETIME_FORMAT(TODAY(), "YYYY-MM-DD")' })).id;
    const day = () => new Date(o.clock.ms).toISOString().slice(0, 10);
    expect(o.cell(o.clients, o.acme, today)).toBe(day());
    for (const id of [o.base.id, o.ws.id]) {
      if (id === o.ws.id) structure.createBase(o.context, o.as(), o.ws.id, { name: 'Another', timeZone: 'UTC' });
      if (id === o.ws.id) structure.removeWorkspace(o.context, o.as(), o.ws.id); else structure.removeBase(o.context, o.as(), o.base.id);
      o.clock.ms += 5 * 86_400_000;
      structure.restorePlace(o.context, o.as(), id);
      expect([o.cell(o.clients, o.acme, today), o.wrong()]).toEqual([day(), []]);
    }
  });
  it('are made and owned by people who manage users', () => {
    const o = office();
    const chief = o.user();
    o.permit(chief, null, 'users.manage');
    const ws = structure.createWorkspace(o.context, o.as(chief), 'Mine').id;
    const base = structure.createBase(o.context, o.as(chief), ws, { name: 'First', timeZone: 'Europe/Berlin' }).id;
    expect(structure.readBase(o.context, o.as(chief), base)).toMatchObject({ name: 'First', timeZone: 'Europe/Berlin', tables: [], workspaceId: ws });
    structure.createTable(o.context, o.as(chief), base, { name: 'T', description: '', fields: [input('Name', 'text')] });
    expect(structure.readBase(o.context, o.as(chief), base).tables).toHaveLength(1);
  });
});

describe('links of a table in the trash', () => {
  const removeTable = (o: ReturnType<typeof office>, id: Id<'table'>) => { o.clock.ms += 1000; structure.removeTable(o.context, o.as(), o.base.id, id); };
  it('leave with it, so their names are free, and come back with it', () => {
    const o = office();
    removeTable(o, o.clients);
    expect([o.schema().fields.has(o.client), o.list().map((item) => item.kind)]).toEqual([false, ['table']]);
    expect(() => o.restore(o.client)).toThrow(/does not exist, or/);
    o.field(o.projects, input('Client', 'text'));
    o.restore(o.clients);
    expect([o.schema().fields.get(o.client)?.name, o.cell(o.projects, o.site, o.client), o.wrong()]).toEqual(['Client 2', [o.acme], []]);
  });
  it('stay in the trash if someone deleted them before', () => {
    const o = office();
    o.removeField(o.projects, o.client);
    removeTable(o, o.clients);
    o.restore(o.clients);
    expect([o.schema().fields.has(o.client), o.schema().fields.has(o.back), o.list().map((item) => item.id)]).toEqual([false, false, [o.client]]);
  });
  it.each([['first', 'second'], ['second', 'first']])('wait for both tables, the %s one restored before the %s', (first) => {
    const o = office();
    removeTable(o, o.clients);
    removeTable(o, o.projects);
    const order = first === 'first' ? [o.clients, o.projects] : [o.projects, o.clients];
    o.restore(order[0]!);
    expect([o.schema().fields.has(o.client), o.schema().fields.has(o.back), o.list().map((item) => item.kind)]).toEqual([false, false, ['table']]);
    o.restore(order[1]!);
    expect([o.cell(o.projects, o.site, o.client), o.cell(o.clients, o.acme, o.back), o.cell(o.projects, o.site, o.rates), o.wrong()]).toEqual([[o.acme], [o.site], 5, []]);
  });
});

describe('old trash', () => {
  const DAY = 86_400_000;
  const rows = (o: ReturnType<typeof office>, table: string) => o.count(`SELECT count(*) AS n FROM ${table}`);
  it('goes for good after its time, and nothing else does', async () => {
    const o = office();
    o.fieldRule(o.person('viewer'), o.rate, 'hidden');
    o.remove(o.clients, o.bolt);
    o.removeField(o.clients, o.rate);
    structure.removeTable(o.context, o.as(), o.base.id, o.table('Old', input('Name', 'text'), input('To', 'link', { tableId: o.projects })).id);
    expect(await purgeTrash(o.db, o.clock.ms + 30 * DAY, 30)).toEqual({ records: 0 });
    expect([rows(o, 'records'), rows(o, 'fields'), rows(o, 'tables')]).toEqual([3, 9, 3]);
    expect(await purgeTrash(o.db, o.clock.ms + 30 * DAY + 1, 30)).toEqual({ records: 1 });
    expect([rows(o, 'records'), rows(o, 'fields'), rows(o, 'tables'), rows(o, 'field_rules'), rows(o, `events WHERE record_id = '${o.bolt}'`), rows(o, `records WHERE cells LIKE '%${o.rate}%'`)]).toEqual([2, 5, 2, 0, 0, 0]);
    expect([o.list(), o.cell(o.projects, o.site, o.client), o.wrong()]).toEqual([[], [o.acme], []]);
  });
  it('takes a whole workspace with everything in it', async () => {
    const o = office();
    const viewer = o.person('viewer');
    o.permit(viewer, o.base, 'export');
    o.recordRule(viewer, { id: o.clients }, is(o.rate, 5));
    o.page(o.interfaceIn(o.base), null);
    o.token(o.owner, [o.base.id], true);
    o.run("INSERT INTO automations (id, base_id, name, draft, state, position, created_at) VALUES ('wflAAAAAAAAAAAAAA', ?, 'A', '{}', 'off', 1, 'x')", o.base.id);
    structure.removeWorkspace(o.context, o.as(), o.ws.id);
    await purgeTrash(o.db, o.clock.ms + 31 * DAY, 30);
    for (const table of ['workspaces', 'bases', 'tables', 'fields', 'views', 'records', 'links', 'events', 'role_grants', 'separate_grants', 'record_rules', 'interfaces', 'pages', 'automations', 'api_token_bases']) expect([table, rows(o, table)]).toEqual([table, 0]);
  });
});
