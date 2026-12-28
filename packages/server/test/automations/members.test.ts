import { ROUTES } from '@sharetable/shared';
import type { FilterGroup, Id, Trigger } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { deleteRecords, restoreRecords } from '../../src/data/records/write.ts';
import { removeBase, removeField, removeView, restore, restorePlace, updateField, updateView } from '../../src/data/structure/index.ts';
import type { Builder } from '../../src/data/structure/index.ts';
import { savedTogether } from '../../src/db/together.ts';
import { baseId, options, p, t, tables, where } from '../records/fixture.ts';
import { grid, matchingWorld } from './matching.ts';
import type { MatchingWorld } from './matching.ts';

const { projects, tasks } = tables;
const isDone = where(p.status, 'is', options.done);
const matches = (filter: FilterGroup): Trigger => ({ type: 'recordMatches', tableId: projects, filter });
const done = { [p.status]: options.done };
const open = { [p.status]: options.open };
const builder = (w: MatchingWorld): Builder => ({ gate: w.full, may: () => true, mayInTrash: () => true });
const context = (w: MatchingWorld) => ({ db: w.db, store: w.store, clock: () => w.now });
const versions = (w: MatchingWorld, id: Id<'automation'>) => w.started(id).map(({ version, data }) => [version, data.cells?.[p.name]]);

describe('records that begin to match', () => {
  it('switching on starts nothing for records that match; leaving and coming back does (test D)', async () => {
    const w = matchingWorld();
    const a = w.project(done);
    const ons = [w.on(matches(isDone)), w.on({ type: 'recordEntersView', tableId: projects, viewId: w.view(isDone) })];
    w.change(a, { [p.name]: 'A' });
    await w.matcher.round();
    for (const on of ons) expect([w.started(on), w.members(on)]).toEqual([[], [a]]);
    for (let times = 1; times <= 2; times += 1) {
      w.change(a, open);
      w.change(a, done);
      await w.matcher.round();
      for (const on of ons) expect(w.started(on)).toHaveLength(times);
    }
  });
  it('a short visit between two rounds counts, with the record of that moment', async () => {
    const w = matchingWorld();
    const a = w.project({ [p.name]: 'before', ...open });
    const on = w.on(matches(isDone));
    w.change(a, { [p.name]: 'visit', ...done });
    w.change(a, { [p.name]: 'after', ...open });
    await w.matcher.round();
    expect(versions(w, on)).toEqual([[1, 'visit']]);
    expect(w.members(on)).toEqual([]);
  });
  it('two saves of one record before a round are two events, in their order', async () => {
    const w = matchingWorld();
    const a = w.project({});
    const on = w.on({ type: 'recordUpdated', tableId: projects, fieldIds: [p.name], viewId: null });
    w.change(a, { [p.name]: 'one' });
    w.change(a, { [p.name]: 'two' });
    await w.matcher.round();
    expect(versions(w, on)).toEqual([[1, 'one'], [1, 'two']]);
  });
  it('the same event twice starts one run', async () => {
    const w = matchingWorld();
    const on = w.on({ type: 'recordCreated', tableId: projects });
    w.project({});
    const row = w.db.prepare('SELECT seq, after, link_names FROM events').get()!;
    await w.matcher.round();
    w.db.prepare('UPDATE events SET after = ?, link_names = ? WHERE seq = ?').run(row['after'] ?? null, row['link_names'] ?? null, row['seq'] ?? null);
    await w.matcher.round();
    expect([w.started(on).length, w.waiting()]).toEqual([1, 0]);
  });
  it('switched off and on again: what happened in between never starts anything', async () => {
    const w = matchingWorld();
    const [on, keepsEventsComing] = [w.on(matches(isDone)), w.on({ type: 'recordCreated', tableId: projects })];
    w.set(on, 'off');
    const a = w.project(done);
    w.set(on, 'on');
    await w.matcher.round();
    expect([w.started(on), w.members(on), w.started(keepsEventsComing).length]).toEqual([[], [a], 1]);
  });
  it('an event from before the automation counts is passed over', async () => {
    const w = matchingWorld();
    const ons = [w.on(matches(isDone)), w.on({ type: 'recordCreated', tableId: projects })];
    w.project(done);
    w.db.prepare('UPDATE automations SET active_from_seq = (SELECT max(seq) FROM events)').run();
    await w.matcher.round();
    for (const on of ons) expect([w.started(on), w.members(on)]).toEqual([[], []]);
    expect(w.waiting()).toBe(0);
  });
  it('publishing reads waiting events with the old version first', async () => {
    const w = matchingWorld();
    const on = w.on(matches(isDone));
    const a = w.project({ [p.name]: 'A', ...done });
    const b = w.project({ [p.name]: 'B', ...open });
    w.publish(on, matches(where(p.status, 'is', options.open)));
    expect(versions(w, on)).toEqual([[1, 'A']]);
    expect(w.members(on)).toEqual([b]);
    w.change(a, open);
    w.change(b, { [p.name]: 'still open' });
    await w.matcher.round();
    expect(versions(w, on)).toEqual([[1, 'A'], [2, 'A']]);
  });
  it('a failed change leaves everything as it was', async () => {
    const w = matchingWorld();
    const on = w.on(matches(isDone));
    w.project(done);
    expect(() => w.matcher.switching(baseId, [on], () => { throw new Error('no'); })).toThrow('no');
    expect([w.runs().length, w.waiting()]).toEqual([0, 1]);
    await w.matcher.round();
    expect(w.started(on)).toHaveLength(1);
  });
  it('a new filter of the view: old events by the old one, then silently the new one', async () => {
    const w = matchingWorld();
    const viewId = w.view(isDone);
    const on = w.on({ type: 'recordEntersView', tableId: projects, viewId });
    const watching = w.on({ type: 'recordUpdated', tableId: projects, viewId, fieldIds: 'all' });
    const [a, b] = [w.project({ [p.name]: 'A', ...done }), w.project({ [p.name]: 'B', ...open })];
    w.change(a, { [p.name]: 'A2' });
    const using = w.matcher.usingView(baseId, viewId);
    expect(new Set(using)).toEqual(new Set([on, watching]));
    w.matcher.switching(baseId, using, () => { updateView(context(w), builder(w), { baseId, tableId: projects }, viewId, { config: grid(where(p.status, 'is', options.open)) }); });
    expect([versions(w, on), versions(w, watching), w.members(on), w.errors]).toEqual([[[1, 'A']], [[1, 'A2']], [b], []]);
    w.change(b, { [p.name]: 'B2' });
    w.change(a, open);
    await w.matcher.round();
    expect(versions(w, on)).toEqual([[1, 'A'], [1, 'A2']]);
  });
  it('a view changed, deleted or restored without `switching` is noticed after the save', async () => {
    const w = matchingWorld();
    w.view(null);
    const viewId = w.view(isDone);
    const place = { baseId, tableId: projects };
    const a = w.project(done);
    const on = w.on({ type: 'recordEntersView', tableId: projects, viewId });
    updateView(context(w), builder(w), place, viewId, { config: grid(null) });
    const b = w.project(open);
    w.matcher.finish(baseId);
    expect(w.started(on).map(({ record }) => record)).toEqual([b]);
    removeView(context(w), builder(w), place, viewId);
    expect(w.members(on)).toEqual([]);
    restore(context(w), builder(w), baseId, viewId);
    expect(w.members(on)).toEqual([a, b].sort());
    // Another width of a column is no reason to go through the table.
    w.db.prepare('DELETE FROM automation_members').run();
    updateView(context(w), builder(w), place, viewId, { name: 'Other name' });
    expect([w.members(on), w.errors]).toEqual([[], []]);
  });
  it('restoring a record fills it in silently and is not "created" (deleted takes it away)', async () => {
    const w = matchingWorld();
    const [on, created] = [w.on(matches(isDone)), w.on({ type: 'recordCreated', tableId: projects })];
    const a = w.project(done);
    deleteRecords(w.store, w.full, { tableId: projects, ids: [a] });
    await w.matcher.round();
    expect([w.started(on).length, w.members(on)]).toEqual([1, []]);
    restoreRecords(w.store, w.full, { tableId: projects, ids: [a] });
    w.change(a, { [p.name]: 'back' });
    await w.matcher.round();
    expect([w.started(on).length, w.started(created).length, w.members(on)]).toEqual([1, 1, [a]]);
  });
  it('a renamed linked record counts for conditions, not as "record updated"', async () => {
    const w = matchingWorld();
    const project = w.project({ [p.name]: 'Old' });
    const [task] = w.create(tasks, { [t.mentions]: [project] });
    const on = w.on({ type: 'recordMatches', tableId: tasks, filter: where(t.mentions, 'contains', 'new') });
    const updated = w.on({ type: 'recordUpdated', tableId: tasks, fieldIds: 'all', viewId: null });
    w.change(project, { [p.name]: 'New' });
    await w.matcher.round();
    expect([w.started(on).map(({ record }) => record), w.started(updated)]).toEqual([[task], []]);
  });
});

describe('the entry in the audit log of a request', () => {
  it('is saved with the change, not with what the matcher does before or after it', async () => {
    const w = matchingWorld();
    const viewId = w.view(isDone);
    const on = w.on({ type: 'recordEntersView', tableId: projects, viewId });
    w.project(done);
    const entries: number[] = [];
    // How many runs there were when it was saved.
    const request = <T>(work: () => T) => savedTogether({ save: () => { entries.push(w.runs().length); }, committed: () => {} }, work);
    request(() => { w.matcher.finish(baseId); });
    expect([entries, w.runs().length]).toEqual([[], 1]);
    // Its transaction, then the matcher fills in.
    request(() => { removeField(context(w), builder(w), { baseId, tableId: projects, fieldId: p.status }); });
    expect([entries, w.members(on)]).toEqual([[1], []]);
    await request(() => { w.project({}); return w.matcher.round(); });
    expect(entries).toEqual([1, 1]);
    request(() => { w.set(on, 'off'); });
    expect([entries, w.errors]).toEqual([[1, 1, 1], []]);
  });
});

describe('tables and fields change under a running automation', () => {
  it('a field in the trash and back starts nothing', async () => {
    const w = matchingWorld();
    const a = w.project({ [p.budget]: 5 });
    const on = w.on(matches({ match: 'all', items: [{ fieldId: p.budget, operator: 'gt', value: 1 }] }));
    removeField(context(w), builder(w), { baseId, tableId: projects, fieldId: p.budget });
    expect(w.members(on)).toEqual([]);
    w.change(a, { [p.name]: 'without budget' });
    restore(context(w), builder(w), baseId, p.budget);
    expect(w.members(on)).toEqual([a]);
    w.change(a, { [p.name]: 'with budget' });
    await w.matcher.round();
    expect([w.started(on), w.errors]).toEqual([[], []]);
  });
  it('a converted field fills in who matches now', async () => {
    const w = matchingWorld();
    const [a, b] = [w.project({ [p.name]: '12' }), w.project({ [p.name]: 'x' })];
    const on = w.on(matches(where(p.name, 'isEmpty')));
    const input = ROUTES.updateField.body.parse({ field: { name: 'name', type: 'number', options: { precision: 0, allowNegative: true } }, acceptLoss: true });
    updateField(context(w), builder(w), { baseId, tableId: projects, fieldId: p.name }, input);
    expect(w.members(on)).toEqual([b]);
    w.change(b, { [p.budget]: 1 });
    w.change(a, { [p.name]: null });
    await w.matcher.round();
    expect([w.started(on).map(({ record }) => record), w.errors]).toEqual([[a], []]);
  });
  it('a formula gets another result because a field it reads was converted', async () => {
    const w = matchingWorld();
    const [a, b] = w.create(tasks, { [t.title]: '7' }, { [t.title]: 'seven' });
    const on = w.on({ type: 'recordMatches', tableId: tasks, filter: where(t.label, 'isEmpty') });
    const input = ROUTES.updateField.body.parse({ field: { name: 'title', type: 'number', options: { precision: 0, allowNegative: true } }, acceptLoss: true });
    updateField(context(w), builder(w), { baseId, tableId: tasks, fieldId: t.title }, input);
    expect([w.cell(tasks, a!, t.label), w.members(on), w.errors]).toEqual(['7', [b], []]);
  });
  it('a base in the trash starts nothing, also not after it came back', async () => {
    const w = matchingWorld();
    const on = w.on(matches(isDone));
    await w.matcher.round();
    const a = w.project(done);
    removeBase(context(w), builder(w), baseId);
    await w.matcher.round();
    expect([w.waiting(), w.runs().length]).toEqual([0, 0]);
    restorePlace(context(w), builder(w), baseId);
    w.change(a, { [p.name]: 'A' });
    await w.matcher.round();
    expect([w.members(on), w.started(on), w.errors]).toEqual([[a], [], []]);
  });
});
