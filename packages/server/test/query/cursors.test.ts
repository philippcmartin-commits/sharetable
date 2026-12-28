import { describe, expect, it } from 'vitest';
import type { Actor, Door, Id } from '@sharetable/shared';
import { listRecordsSchema, newId } from '@sharetable/shared';
import { deleteRecords } from '../../src/data/records/write.ts';
import { Cursors } from '../../src/data/query/cursors.ts';
import { listRecords } from '../../src/data/query/list.ts';
import type { CursorLimits, Holder } from '../../src/data/query/cursors.ts';
import { p, t, tables, users, where } from '../records/fixture.ts';
import { look, notSecret, person, world, unknownField } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks, contracts } = tables;
const stale = ['invalidRequest', 'This cursor is unknown or has expired. Start again without it.', 'cursor'];
const session: Actor = { kind: 'user', userId: users.ada, sessionId: newId('session') };
const ada = person({ actor: session });
const LIST = listRecordsSchema.parse({ size: 2 });
const byName = { sort: [{ field: 'name', direction: 'asc' as const }], pageSize: 2 };
const start = (more: Parameters<typeof world>[0] = {}) => {
  const w = world(more);
  const ids = w.create(projects, ...['E', 'B', 'D', 'A', 'C'].map((name) => ({ [p.name]: name })));
  return { w, id: (name: string) => ids['EBDAC'.indexOf(name)] as Id<'record'> };
};
const firstCursor = async (w: World, who = ada) => (await w.query(who, projects, byName)).cursor ?? '';

describe('a cursor', () => {
  it('goes through all pages without gap or repetition, and a page can be asked for twice', async () => {
    const { w } = start();
    const first = await w.query(ada, projects, byName);
    const second = await w.query(ada, projects, { ...byName, cursor: first.cursor ?? '' });
    const again = await w.query(ada, projects, { ...byName, cursor: first.cursor ?? '' });
    const third = await w.query(ada, projects, { ...byName, pageSize: 50, cursor: second.cursor ?? '' });
    expect([first, second, third].flatMap((page) => page.records.map((record) => record.fields[p.name]))).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(again).toEqual({ ...second, readAt: again.readAt });
    expect(third.cursor).toBeNull();
    expect((await w.query(ada, projects, { ...byName, pageSize: 5 })).cursor).toBeNull();
  });
  it('reads each record as it is now, keeps the order of the first page, and never promises more when the rest is gone', async () => {
    const { w, id } = start();
    const cursor = await firstCursor(w);
    w.update(projects, id('C'), { [p.name]: 'Z' });
    deleteRecords(w.store, w.all, { tableId: projects, ids: [id('D')] });
    w.create(projects, { [p.name]: 'CC' });
    expect(await w.names(ada, projects, { ...byName, cursor })).toEqual(['Z', 'E']);
    deleteRecords(w.store, w.all, { tableId: projects, ids: [id('E')] });
    expect(await w.query(ada, projects, { ...byName, pageSize: 1, cursor })).toMatchObject({ records: [{ id: id('C') }], cursor: null });
  });
  it('does not show a record that was hidden after the first page', async () => {
    const { w, id } = start();
    const ben = person({ userId: users.ben, rows: notSecret });
    const cursor = await firstCursor(w, ben);
    w.update(projects, id('C'), { [p.name]: 'secret' });
    expect(await w.names(ben, projects, { ...byName, cursor })).toEqual(['D', 'E']);
  });
  it('of someone else, of another session, table, query or a made-up one: all the same refusal', async () => {
    const { w } = start();
    w.create(tasks, { [t.title]: 'T' });
    const cursor = await firstCursor(w);
    const next = { ...byName, cursor };
    const other = (actor: Actor) => person({ actor });
    expect(await w.refused(other({ kind: 'user', userId: users.ben, sessionId: newId('session') }), projects, next)).toEqual(stale);
    expect(await w.refused(other({ ...session, sessionId: newId('session') } as Actor), projects, next)).toEqual(stale);
    expect(await w.refused(other({ ...session, viewingAs: { userId: users.ben, baseId: 'appX' } } as Actor), projects, next)).toEqual(stale);
    expect(await w.refused(other({ kind: 'token', userId: users.ada, tokenId: newId('token'), baseIds: [], canWrite: true }), projects, next)).toEqual(stale);
    expect(await w.refused(ada, tasks, { cursor, pageSize: 2 })).toEqual(stale);
    for (const change of [{ sort: [{ field: 'name', direction: 'desc' as const }] }, { sort: [] }, { search: 'a' }, { filter: { match: 'all' as const, items: [{ field: 'name', operator: 'isNotEmpty' as const }] } }]) expect(await w.refused(ada, projects, { ...next, ...change })).toEqual(stale);
    const secret = cursor.split('.')[0] ?? '';
    for (const made of ['', 'x', secret, `${secret}.6`, `${secret}.-1`, `${secret}.1e1`, `${secret.replace(/^./, (char) => (char === 'a' ? 'b' : 'a'))}.2`]) expect(await w.refused(ada, projects, { ...byName, cursor: made })).toEqual(stale);
    expect(await w.refused(ada, projects, next)).toBe('answered');
  });
  it('ends when a rule for rows, links or names changes, so an old order can tell nothing', async () => {
    const { w } = start();
    const next = { sort: [{ field: 'tasks', direction: 'asc' as const }], pageSize: 2 };
    const cursor = (await w.query(ada, projects, next)).cursor ?? '';
    const now = (rights: Parameters<typeof person>[0]) => person({ actor: session, ...rights });
    for (const rights of [{ rows: { [projects]: [where(p.name, 'isNot', 'x')] } }, { doors: { [projects]: where(p.name, 'isNot', 'x') } }, { links: { [tasks]: null } }, { links: { [tasks]: { recordFilters: null, nameReadable: false } } }, { rows: { [tasks]: notSecret[tasks] } }]) {
      expect(await w.refused(now(rights), projects, { ...next, cursor })).toEqual(stale);
    }
    expect(await w.refused(now({ fields: { [p.tasks]: 'hidden' } }), projects, { ...next, cursor })).toEqual(unknownField);
    expect(await w.refused(now({ permissions: { [projects]: [] } }), projects, { ...next, cursor })).toEqual(['notFound', 'This table does not exist']);
    expect(await w.refused(now({}), projects, { ...next, cursor })).toBe('answered');
  });
  it('ends when a rule changes for records further behind a chain of lookups', async () => {
    const { w } = start();
    w.create(tasks, {}, {});
    w.create(contracts, {}, {});
    const ask = { sort: [{ field: look.projectTitles, direction: 'asc' as const }], pageSize: 1 };
    const cursor = (await w.query(ada, contracts, ask)).cursor ?? '';
    expect(await w.refused(person({ actor: session, links: { [tasks]: { recordFilters: [where(p.name, 'isNot', 'x')], nameReadable: true } } }), contracts, { ...ask, cursor })).toEqual(stale);
    expect(await w.refused(ada, contracts, { ...ask, cursor })).toBe('answered');
  });
  it('does not count hidden records in its position', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'secret 1' }, { [p.name]: 'secret 2' }, { [p.name]: 'A' }, { [p.name]: 'B' });
    expect((await w.query(person({ rows: notSecret }), projects, { pageSize: 1 })).cursor).toMatch(/\.1$/);
  });
  it('ends when a field of the search is hidden, or the view changes', async () => {
    const { w } = start();
    const viewId = w.view(projects, { filter: where(p.name, 'isNot', 'x') });
    const cursor = async (input: object) => (await w.query(ada, projects, { ...input, pageSize: 1 })).cursor ?? '';
    const [searching, viewing] = [await cursor({ search: '2026' }), await cursor({ viewId })];
    expect(await w.refused(person({ actor: session, fields: { [p.created]: 'hidden' } }), projects, { search: '2026', cursor: searching })).toEqual(stale);
    expect(await w.refused(ada, projects, { viewId, cursor: viewing })).toBe('answered');
    w.db.prepare("UPDATE views SET config = replace(config, '\"x\"', '\"y\"') WHERE id = ?").run(viewId);
    expect(await w.refused(ada, projects, { viewId, cursor: viewing })).toEqual(stale);
  });
  it('works only through the door it was made through, also where both show the same', async () => {
    const { w } = start();
    const through = (...door: [Id<'page'>, boolean, number?]): Door => ({ via: 'page', pageId: door[0], draft: door[1], ...(door[2] === undefined ? {} : { item: door[2] }) });
    const [one, other] = [newId('page'), newId('page')];
    const doors: Door[] = [{ via: 'base' }, through(one, false), through(one, true), through(one, false, 0), through(one, false, 1), through(other, false)];
    for (const mine of doors) {
      const cursor = await firstCursor(w, person({ actor: session, door: mine }));
      const list = (await listRecords(w.reads, person({ actor: session, door: mine }), projects, LIST)).head?.list ?? '';
      for (const door of doors) {
        const who = person({ actor: session, door });
        const again = listRecords(w.reads, who, projects, { ...LIST, list }).then(() => 'answered', () => 'refused');
        expect([await w.refused(who, projects, { ...byName, cursor }), await again]).toEqual(door === mine ? ['answered', 'answered'] : [stale, 'refused']);
      }
    }
  });
  it('ends after a time without use', async () => {
    const { w } = start();
    const cursor = await firstCursor(w);
    w.clock.ms += 50_000;
    expect(await w.refused(ada, projects, { ...byName, cursor })).toBe('answered');
    w.clock.ms += 50_000;
    expect(await w.refused(ada, projects, { ...byName, cursor })).toBe('answered');
    w.clock.ms += 60_001;
    expect(await w.refused(ada, projects, { ...byName, cursor })).toEqual(stale);
  });
});

const LIMITS: CursorLimits = { people: { records: 100, lists: 5, perOne: { records: 100, lists: 3 } }, links: { records: 40, lists: 4, perOne: { records: 20, lists: 2 } }, idleMs: 1000 };
describe('the memory for cursors', () => {
  const actor = (userId: Id<'user'>): Holder => ({ actor: { kind: 'user', userId, sessionId: 'sesX' }, door: { via: 'base' } });
  const list = (length: number) => Array.from({ length }, () => 'recX' as const);
  it('stays below its limits: per person first, then the longest unused of all', () => {
    const cursors = new Cursors(() => 0, LIMITS);
    const works = (secret: string, userId: Id<'user'>) => { try { cursors.find(`${secret}.0`, actor(userId), 'k'); return true; } catch { return false; } };
    const ben = cursors.keep(actor('usrBen'), 'k', list(10));
    const ada = Array.from({ length: 6 }, () => cursors.keep(actor('usrAda'), 'k', list(10)));
    expect(cursors.size()).toEqual({ lists: 4, records: 40 });
    expect(works(ben, 'usrBen')).toBe(true);
    expect(ada.map((secret) => works(secret, 'usrAda'))).toEqual([false, false, false, true, true, true]);
    // Ben's was used before these three, so it goes first when space is needed.
    cursors.keep(actor('usrC'), 'k', list(65));
    expect(cursors.size().records).toBeLessThanOrEqual(100);
    expect(works(ben, 'usrBen')).toBe(false);
    // One that is larger than everything is kept alone, or nobody could page through it.
    const large = cursors.keep(actor('usrD'), 'k', list(500));
    expect(cursors.size()).toEqual({ lists: 1, records: 500 });
    expect(works(large, 'usrD')).toBe(true);
    for (let index = 0; index < 20; index += 1) cursors.keep(actor(`usr${index}`), 'k', list(1));
    expect(cursors.size()).toEqual({ lists: 5, records: 5 });
  });
  it('gives links a share of their own, so that strangers push out neither the lists of people nor all of another link', () => {
    const cursors = new Cursors(() => 0, LIMITS);
    const through = (viewLinkId: Id<'viewLink'>, from = ''): Holder => ({ actor: { kind: 'viewLink', viewLinkId, interfaceId: 'itfX', pageIds: [], from }, door: { via: 'base' } });
    const works = (secret: string, holder: Holder) => { try { cursors.find(`${secret}.0`, holder, 'k'); return true; } catch { return false; } };
    const people = (['usrA', 'usrB', 'usrC', 'usrD', 'usrE'] as const).map((id) => [cursors.keep(actor(id), 'k', list(20)), actor(id)] as const);
    const [quiet, busy] = [through('vlnQuiet'), through('vlnBusy', 'somewhere')];
    const other = cursors.keep(quiet, 'k', list(10));
    for (let index = 0; index < 9; index += 1) cursors.keep(busy, 'k', list(index % 2 === 0 ? 15 : 1));
    expect(works(other, quiet)).toBe(true);
    for (const id of ['vlnC', 'vlnD', 'vlnE', 'vlnF'] as const) cursors.keep(through(id), 'k', list(30));
    expect(people.map(([secret, holder]) => works(secret, holder))).toEqual([true, true, true, true, true]);
    expect(works(other, quiet)).toBe(false);
  });
  it('lets go of old lists', () => {
    let now = 0;
    const cursors = new Cursors(() => now, LIMITS);
    cursors.keep(actor('usrA'), 'k', list(10));
    now = 1001;
    cursors.keep(actor('usrB'), 'k', list(7));
    expect(cursors.size()).toEqual({ lists: 1, records: 7 });
  });
});
