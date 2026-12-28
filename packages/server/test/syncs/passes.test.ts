import type { Cause, Id } from '@sharetable/shared';
import { SYNC_LIMITS } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { decisive, originOf } from '../../src/data/syncs/origins.ts';
import { askAgain } from '../../src/data/syncs/making.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

const NEW = { sourceId: null, pair: null };
/** Through how many syncs a change has come. A circle ends by it, and nothing else may. */
const [OWN, OTHER] = ['synOwn0000000000' as Id<'sync'>, 'synOther00000000' as Id<'sync'>];
const by = (syncId: Id<'sync'>, passes: number, more: Partial<Cause> = {}): Cause => ({ userId: null, via: 'sync', sync: { syncId, passes }, ...more });
const person: Cause = { userId: 'usrAda0000000000' as Id<'user'>, via: 'app' };
let h: House;
beforeAll(async () => { h = await house(); });

describe('what a change is counted as', () => {
  const passes = (...causes: Cause[]) => originOf(h.work.db, OWN, causes, NEW).passes;
  it('is one more than before, and one for what a person did', () => {
    expect([passes(), passes(person), passes(by(OTHER, 4)), passes(by(OTHER, 4), by(OTHER, 7))]).toEqual([1, 1, 5, 5]);
  });
  it('begins again with anything new, and does not count what the sync wrote itself', () => {
    expect([passes(by(OTHER, 9), person), passes(by(OWN, 9), person), passes(by(OTHER, 9), by(OWN, 2)), passes(by(OWN, 9))]).toEqual([1, 1, 10, 9]);
  });
  it('knows changes from before syncs were counted', () => { expect(passes({ userId: null, via: 'sync', sync: { syncId: OTHER } } as unknown as Cause)).toBe(2); });
  it('keeps the longest chain of automations, and the mark of a stranger, but no name with it', () => {
    const chain = (depth: number): Cause['automation'] => ({ automationId: 'autA' as Id<'automation'>, runId: `run${depth}` as Id<'run'>, depth });
    const causes = [by(OTHER, 1, { automation: chain(3)! }), { ...person, automation: chain(1)! }, { userId: null, via: 'form' } as Cause];
    expect(originOf(h.work.db, OWN, causes, NEW)).toEqual({ userId: null, passes: 1, automation: chain(3), byStranger: true });
    expect(decisive([by(OTHER, 1), person], OWN)).toBe(person);
    expect(decisive([person, by(OWN, 1)], OWN)).toBe(person);
    expect(originOf(h.work.db, OWN, [person], NEW)).toEqual({ userId: person.userId, passes: 1 });
  });
});

describe('a change that came through too many', () => {
  let copy: Copy;
  let id: Id<'record'>;
  /** As if other syncs had passed it on. */
  const passed = (notes: string, passes: number, alongside: () => void = () => {}) => {
    const { store } = h.work.running.parts;
    store.transaction(h.work.base as Id<'base'>, by(OTHER, passes), (stage) => { stage.setCell(h.work.tasks, id, h.work.notes, notes, true); }, () => undefined);
    alongside();
  };
  const there = () => h.column(h.clients, copy.tableId, copy.of(h.work.notes));
  beforeAll(async () => {
    id = await h.work.add(h.work.tasks, { [h.work.name]: 'Poster', [h.work.notes]: 'one' });
    copy = await h.sync([h.work.name, h.work.notes], { back: [h.work.notes] });
  });

  it('goes on up to the limit, and then the sync rests and says why', async () => {
    passed('two', SYNC_LIMITS.passes - 1);
    await h.settled();
    expect([await there(), (await h.view(copy.id)).state]).toEqual([['two'], 'on']);
    passed('three', SYNC_LIMITS.passes);
    await h.settled();
    expect([await there(), (await h.view(copy.id)).reason]).toEqual([['two'], 'circle']);
    expect((await h.log(copy.id))[0]).toMatchObject({ kind: 'paused', reason: 'circle', by: null });
  });
  it('counts from the start again once somebody lets the sync go on', async () => {
    await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/resume`);
    await h.settled();
    expect([await there(), (await h.view(copy.id)).state]).toEqual([['three'], 'on']);
  });
  it('counts as well when all records are compared instead of reading what happened', async () => {
    passed('four', SYNC_LIMITS.passes, () => { askAgain(h.work.db, copy.id); });
    await h.settled();
    expect([await there(), (await h.view(copy.id)).reason]).toEqual([['three'], 'circle']);
    await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/resume`);
    await h.settled();
  });
  it('is no matter if both sides are equal by now', async () => {
    const { store } = h.work.running.parts;
    passed('five', 1);
    await h.settled();
    store.transaction(h.work.base as Id<'base'>, by(OTHER, SYNC_LIMITS.passes + 5), (stage) => { stage.setCell(h.work.tasks, id, h.work.notes, 'six', true); stage.setCell(h.work.tasks, id, h.work.notes, 'five', true); }, () => undefined);
    await h.settled();
    expect([await there(), (await h.view(copy.id)).state]).toEqual([['five'], 'on']);
  });
  it('is never what quick changes on both sides look like', async () => {
    const [row] = await h.rows(h.clients, copy.tableId);
    for (let nr = 0; nr < SYNC_LIMITS.passes + 15; nr += 1) {
      await Promise.all([h.work.change(id, { [h.work.notes]: `source ${nr}` }), h.change(h.clients, copy.tableId, row!.id, { [copy.of(h.work.notes)]: `copy ${nr}` })]);
    }
    await h.settled();
    expect((await h.view(copy.id)).state).toBe('on');
    expect(await there()).toEqual(await h.column(h.work.base, h.work.tasks, h.work.notes));
  });
});

it('a change passes a long chain of copies in both directions', async () => {
  const { work } = h;
  const first = await h.table(work.base, 'Chain', [{ name: 'Name', type: 'text', options: {} }]);
  const row = await work.add(first.id, { [first.fields[0]!]: 'one' });
  const links: { base: Id<'base'>; table: Id<'table'>; name: Id<'field'> }[] = [{ base: work.base as Id<'base'>, table: first.id, name: first.fields[0]! }];
  for (let nr = 0; nr < 5; nr += 1) {
    const from = links.at(-1)!;
    const base = (await work.must('ada', 'POST', `/workspaces/${work.workspaceId}/bases`, { name: `Base ${nr}`, timeZone: 'UTC' })).id;
    const copy = await h.sync([from.name], { into: base, from: from.table, back: [from.name] });
    links.push({ base, table: copy.tableId, name: copy.of(from.name) });
  }
  const last = links.at(-1)!;
  const said = () => Promise.all(links.map(async ({ base, table, name }) => (await h.column(base, table, name))[0]));
  await work.change(row, { [first.fields[0]!]: 'two' }, 'ada', first.id);
  await h.settled();
  expect(new Set(await said())).toEqual(new Set(['two']));
  await h.change(last.base, last.table, (await h.rows(last.base, last.table))[0]!.id, { [last.name]: 'three' });
  await h.settled();
  expect(new Set(await said())).toEqual(new Set(['three']));
});
