import { expect, it, describe } from 'vitest';
import type { Id } from '@sharetable/shared';
import type { Stage } from '../../src/data/memory/stage.ts';
import { createIn } from '../../src/data/records/create.ts';
import { keepUnseen } from '../../src/data/records/order.ts';
import { updateIn } from '../../src/data/records/update.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { baseId, c, eventsAfter, everything, fromDatabase, lastSeq, p, t, tables, world } from './fixture.ts';

const { projects, tasks, contracts } = tables;

describe('links', () => {
  it('appear on both sides, whichever side is written, each with its own event and revision', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' });
    const [paint = 'recX', dig = 'recX'] = w.create(tasks, { [t.title]: 'Paint', [t.project]: [house] }, { [t.title]: 'Dig' });
    expect(w.cell(projects, house, p.tasks)).toEqual([paint]);
    const before = lastSeq(w.db);
    w.update(projects, garden, { [p.tasks]: [{ id: dig }] });
    expect(w.cell(tasks, dig, t.project)).toEqual([garden]);
    const events = eventsAfter(w.db, before);
    expect(events.map((event) => [event.id, event.kind, event.revision])).toEqual([[garden, 'recordUpdated', 2], [dig, 'recordUpdated', 2]]);
    expect(events[1]?.changes[t.project]).toEqual({ added: [garden], removed: [] });
    expect(events[1]?.changes[t.label]).toEqual({ from: 'Dig @ ', to: 'Dig @ Garden' });
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('keep the order the person gave, after a restart too', () => {
    const w = world();
    const [a = 'recX', b = 'recX', d = 'recX'] = w.create(tasks, { [t.title]: 'A' }, { [t.title]: 'B' }, { [t.title]: 'D' });
    const [house = 'recX'] = w.create(projects, { [p.tasks]: [d, a, b] });
    for (const order of [[b, d, a], [a, b], [d, a, b], [b, a], [a, d, b]]) {
      w.update(projects, house, { [p.tasks]: order });
      expect(w.cell(projects, house, p.tasks)).toEqual(order);
      expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
    }
  });
  it('stay in order when one transaction adds to a cell from both sides', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const [a = 'recX', b = 'recX'] = w.create(tasks, {}, {});
    const add = (stage: Stage) => createIn(stage, w.all, { tableId: tasks, records: [{ fields: { [t.project]: [house] } }] })[0] ?? 'recX';
    const [first, last] = w.store.transaction(baseId, w.all.cause, (stage) => {
      const one = add(stage);
      updateIn(stage, w.all, { tableId: projects, records: [{ id: house, fields: { [p.tasks]: [b, one, a] } }] });
      return [one, add(stage)] as const;
    }, (value) => value);
    expect(w.cell(projects, house, p.tasks)).toEqual([b, first, a, last]);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('move when the other side takes one link', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, {}, {});
    const [paint = 'recX', dig = 'recX'] = w.create(tasks, { [t.project]: [house] }, { [t.project]: [house] });
    const before = lastSeq(w.db);
    w.update(projects, garden, { [p.tasks]: [paint] });
    expect([w.cell(projects, house, p.tasks), w.cell(projects, garden, p.tasks), w.cell(tasks, paint, t.project)]).toEqual([[dig], [paint], [garden]]);
    expect(eventsAfter(w.db, before).map((event) => event.id).sort()).toEqual([house, garden, paint].sort());
    expect(w.cell(projects, house, p.count)).toBe(1);
    expect(w.db.prepare('SELECT count(*) AS n FROM links').get()).toEqual({ n: 2 });
  });
  it('move when both sides take one link, from either side', () => {
    const w = world();
    const [house = 'recX', garden = 'recX'] = w.create(projects, {}, {});
    const [one = 'recX', two = 'recX'] = w.create(contracts, { [c.project]: [house] }, { [c.project]: [garden] });
    w.update(projects, house, { [p.contract]: [two] });
    expect([w.cell(projects, house, p.contract), w.cell(projects, garden, p.contract), w.cell(contracts, one, c.project), w.cell(contracts, two, c.project)]).toEqual([[two], null, null, [house]]);
    w.update(contracts, one, { [c.project]: [house] });
    expect([w.cell(projects, house, p.contract), w.cell(contracts, one, c.project), w.cell(contracts, two, c.project)]).toEqual([[one], [house], null]);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('move within one request, and the record that lost and got nothing has no event', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const before = lastSeq(w.db);
    const [first = 'recX', second = 'recX'] = w.create(contracts, { [c.project]: [house] }, { [c.project]: [house] });
    expect([w.cell(contracts, first, c.project), w.cell(contracts, second, c.project), w.cell(projects, house, p.contract)]).toEqual([null, [house], [second]]);
    expect(eventsAfter(w.db, before).map((event) => event.id)).toEqual([first, house, second]);
  });
  it('work within one table and from a record to itself', () => {
    const w = world();
    const [a = 'recX', b = 'recX'] = w.create(tasks, { [t.title]: 'A' }, { [t.title]: 'B' });
    const before = lastSeq(w.db);
    w.update(tasks, a, { [t.blocks]: [a, b] });
    expect([w.cell(tasks, a, t.blocks), w.cell(tasks, a, t.blockedBy), w.cell(tasks, b, t.blockedBy)]).toEqual([[a, b], [a], [a]]);
    expect(eventsAfter(w.db, before)).toHaveLength(2);
    w.update(tasks, b, { [t.blockedBy]: [b], [t.blocks]: [b, a] });
    expect([w.cell(tasks, a, t.blocks), w.cell(tasks, a, t.blockedBy), w.cell(tasks, b, t.blocks), w.cell(tasks, b, t.blockedBy)]).toEqual([[a], [a, b], [b, a], [b]]);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
    w.update(tasks, a, { [t.blocks]: null });
    expect(w.cell(tasks, a, t.blockedBy)).toEqual([b]);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('without a field on the other side leave that record alone, but can be followed back', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    const before = lastSeq(w.db);
    const [note = 'recX', other = 'recX'] = w.create(tasks, { [t.mentions]: [house] }, {});
    expect(eventsAfter(w.db, before).map((event) => event.id)).toEqual([note, other]);
    const found = w.store.transaction(w.commits[0]?.baseId ?? 'appX', { userId: null, via: 'system' }, (stage) => {
      const mentions = stage.schema.fields.get(t.mentions);
      return mentions?.type === 'link' ? [...stage.linking(mentions, [house])] : [];
    }, (value) => value);
    expect(found).toEqual([note]);
  });
  it('are refused when the record does not exist or belongs to another table', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, {});
    const [task = 'recX'] = w.create(tasks, {});
    for (const wrong of ['recAAAAAAAAAAAAAA', house]) {
      expect(() => updateRecords(w.store, w.all, { tableId: projects, records: [{ id: house, fields: { [p.tasks]: [task, wrong] } }] }))
        .toThrow(expect.objectContaining({ code: 'notFound', path: ['records', 0, 'fields', p.tasks] }));
    }
    expect(w.cell(projects, house, p.tasks)).toBeNull();
  });
});

describe('keeping what the person does not see', () => {
  const unseen = (item: string) => item.startsWith('x');
  it.each<[string, string, string]>([
    ['a x1 b', 'a b', 'a x1 b'], ['a x1 b', 'b a', 'b a x1'], ['x1 a x2 x3 b', 'b', 'x1 x2 x3 b'], ['a x1', '', 'x1'], ['a b', 'b c', 'b c'], ['a x1', 'c a', 'c a x1'],
  ])('%s, saved as %s, gives %s', (before, saved, after) => {
    const list = (text: string) => text.split(' ').filter(Boolean);
    expect(keepUnseen(list(before), list(saved), unseen)).toEqual(list(after));
  });
});

it('a cell with more links than allowed, made from the other side, can still be edited', () => {
  const w = world();
  const [house = 'recX', other = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Other' });
  const made: Id<'record'>[] = [];
  for (let round = 0; round < 51; round += 1) made.push(...w.create(tasks, ...Array.from({ length: 100 }, () => (round < 50 ? { [t.project]: [house] } : {}))));
  const free = made.slice(5000);
  for (const id of free.slice(0, 2)) w.update(tasks, id, { [t.project]: [house] });
  const all = w.cell(projects, house, p.tasks) as Id<'record'>[];
  expect(all).toHaveLength(5002);
  w.update(projects, house, { [p.name]: 'Home', [p.tasks]: all.toReversed() });
  expect(() => w.update(projects, house, { [p.tasks]: [...all, free[2]] })).toThrow(/At most 5000/);
  w.update(projects, house, { [p.tasks]: all.slice(1) });
  expect(w.cell(projects, house, p.tasks)).toHaveLength(5001);
  expect(() => w.update(projects, house, { [p.tasks]: all })).toThrow(/At most 5000/);
  expect(() => w.update(projects, other, { [p.tasks]: made.slice(0, 5001) })).toThrow(/At most 5000/);
});
