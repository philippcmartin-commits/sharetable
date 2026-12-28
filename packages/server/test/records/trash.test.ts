import { describe, expect, it } from 'vitest';
import { deleteRecords, restoreRecords } from '../../src/data/records/write.ts';
import { c, eventsAfter, everything, fromDatabase, gate, lastSeq, p, refusal, rowsIn, t, tables, users, where, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks, contracts } = tables;
type Rec = `rec${string}`;
const remove = (w: World, tableId: `tbl${string}`, ...ids: Rec[]) => deleteRecords(w.store, w.all, { tableId, ids });
const restore = (w: World, tableId: `tbl${string}`, ...ids: Rec[]) => restoreRecords(w.store, w.all, { tableId, ids });
const same = (w: World) => expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));

describe('trash', () => {
  it('takes links out of the other cells and brings them back in their place', () => {
    const w = world();
    const [a = 'recX', b = 'recX', d = 'recX'] = w.create(tasks, { [t.title]: 'A' }, { [t.title]: 'B' }, { [t.title]: 'D' });
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.tasks]: [a, b, d] });
    let before = lastSeq(w.db);
    w.clock.ms += 5000;
    const modified = w.get(projects, house)?.modifiedAt;
    expect(remove(w, tasks, b).records).toEqual([{ id: b, revision: 3 }]);
    expect(w.get(tasks, b)).toBeUndefined();
    expect([w.cell(projects, house, p.tasks), w.cell(projects, house, p.count)]).toEqual([[a, d], 2]);
    expect(eventsAfter(w.db, before).map((event) => [event.kind, event.id, event.changes])).toEqual([
      ['recordDeleted', b, {}], ['recordUpdated', house, { [p.tasks]: { added: [], removed: [b] }, [p.count]: { from: 3, to: 2 } }],
    ]);
    same(w);
    before = lastSeq(w.db);
    expect(restore(w, tasks, b)).toEqual({ records: [{ id: b, revision: 4 }], emptiedLinks: [] });
    expect([w.cell(projects, house, p.tasks), w.cell(projects, house, p.count), w.cell(tasks, b, t.project)]).toEqual([[a, b, d], 3, [house]]);
    expect(eventsAfter(w.db, before).map((event) => [event.kind, event.id, event.changes])).toEqual([
      ['recordRestored', b, {}], ['recordUpdated', house, { [p.tasks]: { added: [b], removed: [] }, [p.count]: { from: 2, to: 3 } }],
    ]);
    expect(w.get(projects, house)?.modifiedAt).toBe(modified);
    same(w);
  });
  it('recalculates what changed while a record was away', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    const [task = 'recX'] = w.create(tasks, { [t.title]: 'A', [t.project]: [house] });
    remove(w, tasks, task);
    w.update(projects, house, { [p.name]: 'Villa' });
    const before = lastSeq(w.db);
    restore(w, tasks, task);
    expect(eventsAfter(w.db, before)[0]?.changes).toEqual({ [t.label]: { from: 'A @ House', to: 'A @ Villa' } });
    same(w);
  });
  it('keeps the link when the cell is saved in the meantime, and when both ends were in the trash', () => {
    const w = world();
    const [a = 'recX', b = 'recX', d = 'recX'] = w.create(tasks, {}, {}, {});
    const [house = 'recX'] = w.create(projects, { [p.tasks]: [a, b] });
    remove(w, tasks, b);
    w.update(projects, house, { [p.tasks]: [d, a] });
    restore(w, tasks, b);
    expect(w.cell(projects, house, p.tasks)).toEqual([d, a, b]);
    remove(w, projects, house);
    remove(w, tasks, b);
    expect(w.cell(tasks, a, t.project)).toBeNull();
    restore(w, projects, house);
    expect(w.cell(projects, house, p.tasks)).toEqual([d, a]);
    restore(w, tasks, b);
    expect(w.cell(projects, house, p.tasks)).toEqual([d, a, b]);
    same(w);
  });
  it('leaves a link out that was used otherwise, and says so', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, {}, {});
    const [one = 'recX', two = 'recX'] = w.create(contracts, { [c.project]: [house] }, {});
    remove(w, contracts, one);
    w.update(projects, house, { [p.contract]: [two] });
    expect(restore(w, contracts, one).emptiedLinks).toEqual([{ recordId: one, fieldId: c.project }]);
    expect([w.cell(projects, house, p.contract), w.cell(contracts, one, c.project)]).toEqual([[two], null]);
    same(w);
    remove(w, projects, house);
    w.update(contracts, two, { [c.project]: [garden] });
    const hidden = gate({ fields: { [p.contract]: 'hidden' } });
    expect(restoreRecords(w.store, hidden, { tableId: projects, ids: [house] }).emptiedLinks).toEqual([]);
    expect([w.cell(projects, garden, p.contract), w.cell(projects, house, p.contract)]).toEqual([[two], null]);
    expect(w.db.prepare('SELECT count(*) AS n FROM links').get()).toEqual({ n: 1 });
    same(w);
  });
  it('gives a field for one link the newest one when several come back together', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const [one = 'recX'] = w.create(contracts, { [c.project]: [house] });
    remove(w, contracts, one);
    const [two = 'recX'] = w.create(contracts, { [c.project]: [house] });
    remove(w, contracts, two);
    expect(restore(w, contracts, one, two).emptiedLinks).toEqual([{ recordId: one, fieldId: c.project }]);
    expect(w.cell(projects, house, p.contract)).toEqual([two]);
    same(w);
  });
  it('works with links inside one table, to itself, and without a field on the other side', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const [a = 'recX', b = 'recX'] = w.create(tasks, { [t.mentions]: [house] }, {});
    w.update(tasks, a, { [t.blocks]: [a, b] });
    w.update(tasks, b, { [t.blocks]: [a] });
    const state = everything(w.store.memory).map((table) => Object.values(table).map((record) => record.cells));
    remove(w, tasks, a, b);
    expect(eventsAfter(w.db).slice(-2).map((event) => event.kind)).toEqual(['recordDeleted', 'recordDeleted']);
    remove(w, projects, house);
    restore(w, tasks, b);
    expect(w.get(tasks, b)?.cells[t.blocks]).toBeUndefined();
    restore(w, tasks, a);
    same(w);
    expect(w.cell(tasks, a, t.mentions)).toBeNull();
    const before = lastSeq(w.db);
    restore(w, projects, house);
    expect(eventsAfter(w.db, before).map((event) => event.id)).toEqual([house, a]);
    remove(w, tasks, a, b);
    restore(w, tasks, a, b);
    expect(everything(w.store.memory).map((table) => Object.values(table).sort((x, y) => x.number - y.number).map((record) => record.cells))).toEqual(state);
    same(w);
  });
  it('needs the permission and sight for both directions, and refuses all or nothing', () => {
    const w = world();
    const [house = 'recX', secret = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'secret' });
    const ben = gate({ userId: users.ben, rows: { [projects]: [where(p.name, 'doesNotContain', 'secret')] } });
    const state = rowsIn(w.db);
    expect(() => deleteRecords(w.store, ben, { tableId: projects, ids: [house, secret] })).toThrow(refusal('notFound', 'ids', 1) as Error);
    expect(rowsIn(w.db)).toEqual(state);
    remove(w, projects, house, secret);
    expect(() => remove(w, projects, house)).toThrow(refusal('notFound') as Error);
    expect(() => restoreRecords(w.store, ben, { tableId: projects, ids: [house, secret] })).toThrow(refusal('notFound', 'ids', 1) as Error);
    expect(() => restoreRecords(w.store, ben, { tableId: tasks, ids: [house] })).toThrow(refusal('notFound') as Error);
    restoreRecords(w.store, ben, { tableId: projects, ids: [house, house] });
    expect(() => restore(w, projects, house)).toThrow(refusal('notFound') as Error);
    same(w);
  });
});
