import { describe, expect, it } from 'vitest';
import type { Gate } from '../../src/data/gate.ts';
import { upsertRecords } from '../../src/data/records/write.ts';
import { everything, fromDatabase, gate, p, refusal, rowsIn, t, tables, users, where, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks } = tables;
const upsert = (w: World, who: Gate, matchBy: `fld${string}`[], ...records: Record<string, unknown>[]) =>
  upsertRecords(w.store, who, { tableId: projects, matchBy, records: records.map((fields) => ({ fields })) });

describe('update or create', () => {
  it('updates the match, creates the rest, and uses one record for equal entries', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.budget]: 1 });
    const answer = upsert(w, w.all, [p.name], { [p.name]: 'House', [p.budget]: 2 }, { [p.name]: 'New', [p.budget]: 3 }, { [p.name]: 'New', [p.budget]: 4 });
    const created = answer.records[1]?.id ?? 'recX';
    expect(answer).toEqual({ records: [{ id: house, revision: 2 }, { id: created, revision: 1 }, { id: created, revision: 1 }], created: [created] });
    expect([w.cell(projects, house, p.budget), w.cell(projects, created, p.budget)]).toEqual([2, 4]);
    expect(Object.keys(everything(w.store.memory)[0] ?? {})).toHaveLength(2);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('needs all values to match, lists in any order', () => {
    const w = world();
    const [a = 'recX', b = 'recX'] = w.create(tasks, {}, {});
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.team]: [users.ada, users.ben], [p.tasks]: [a, b] });
    expect(upsert(w, w.all, [p.name, p.team, p.tasks], { [p.name]: 'House', [p.team]: [users.ben, users.ada], [p.tasks]: [b, a] }).records).toEqual([{ id: house, revision: 1 }]);
    expect(w.cell(projects, house, p.tasks), 'the order is not a change').toEqual([a, b]);
    expect(upsert(w, w.all, [p.name, p.team], { [p.name]: 'House', [p.team]: [users.ben] }).created).toHaveLength(1);
  });
  it('refuses several matches, missing and empty values and fields that cannot match', () => {
    const w = world();
    w.create(projects, { [p.name]: 'Twin' }, { [p.name]: 'Twin' });
    const state = rowsIn(w.db);
    const cases: [`fld${string}`[], Record<string, unknown>, string, (string | number)[]][] = [
      [[p.name], { [p.name]: 'Twin' }, 'conflict', ['records', 1]], [[p.name], { [p.budget]: 1 }, 'invalidRequest', ['records', 1, 'fields', p.name]], [[p.name], { [p.name]: '' }, 'invalidValue', ['records', 1, 'fields', p.name]],
      [[p.count], { [p.count]: 1 }, 'invalidRequest', ['matchBy', 0]], [[p.name, t.title], { [p.name]: 'x' }, 'notFound', ['matchBy', 1]],
    ];
    for (const [matchBy, record, code, path] of cases) expect(() => upsert(w, w.all, matchBy, { [p.name]: 'First' }, record)).toThrow(refusal(code, ...path) as Error);
    expect(rowsIn(w.db)).toEqual(state);
  });
  it('creates a second record when the match is hidden, by a rule or by hidden links', () => {
    const w = world();
    const [hidden = 'recX'] = w.create(projects, { [p.name]: 'House', [p.budget]: 13 });
    const ben = gate({ userId: users.ben, rows: { [projects]: [where(p.budget, 'isNot', '13')], [tasks]: [where(t.title, 'doesNotContain', 'secret')] } });
    const [made = 'recX'] = upsert(w, ben, [p.name], { [p.name]: 'House', [p.budget]: 1 }).created;
    expect(made).not.toBe(hidden);
    expect(w.cell(projects, hidden, p.budget)).toBe(13);
    const [open = 'recX', secret = 'recX'] = w.create(tasks, { [t.title]: 'A' }, { [t.title]: 'secret' });
    w.update(projects, made, { [p.tasks]: [open, secret] });
    expect(upsert(w, ben, [p.tasks], { [p.tasks]: [open], [p.budget]: 2 }).records[0]?.id).toBe(made);
    expect(w.cell(projects, made, p.tasks)).toEqual([open, secret]);
    expect(() => upsert(w, ben, [p.tasks], { [p.tasks]: [secret] })).toThrow(refusal('notFound') as Error);
  });
  it('matches by a field that is only readable, but needs a hidden one to be unknown', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    const reads = gate({ fields: { [p.name]: 'readOnly', [p.budget]: 'hidden' } });
    expect(upsert(w, reads, [p.name], { [p.name]: 'House', [p.team]: [users.ada] }).records[0]?.id).toBe(house);
    expect(() => upsert(w, reads, [p.name], { [p.name]: 'Other' })).toThrow(refusal('notAllowed', 'records', 0, 'fields', p.name) as Error);
    expect(() => upsert(w, reads, [p.budget], { [p.budget]: 1 })).toThrow(refusal('notFound', 'matchBy', 0) as Error);
  });
});
