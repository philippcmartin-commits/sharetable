import { DEFAULT_RUN_SETTINGS } from '@sharetable/shared';
import type { FilterGroup, Id, Trigger } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { Matcher } from '../../src/automation/matching/matcher.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { baseId, options, p, t, tables, where } from '../records/fixture.ts';
import { DAY, all, day, matchingWorld, more } from './matching.ts';
import type { MatchingWorld } from './matching.ts';

const { projects, tasks } = tables;
const matches = (filter: FilterGroup): Trigger => ({ type: 'recordMatches', tableId: projects, filter });
const overdue = matches(all({ fieldId: more.due, operator: 'lt', value: day('today') }));
const records = (w: MatchingWorld, id: Id<'automation'>) => w.started(id).map(({ record }) => record);

describe('a stop between a change of fields and the silent refill', () => {
  it('is made up for after the start: nothing begins, and nothing that begins later is missed', async () => {
    const w = matchingWorld();
    const [a, b] = [w.project({ [p.status]: options.open }), w.project({ [p.status]: options.done })];
    const on = w.on(matches(where(p.status, 'isEmpty')));
    // The server stops right after the COMMIT.
    w.matcher.onCommit = () => {};
    const clear = (isEmpty: boolean, id: Id<'record'>) => { w.store.structure(baseId, () => {
      w.db.prepare("UPDATE records SET cells = CASE WHEN ? THEN json_remove(cells, '$.' || ?) ELSE json_set(cells, '$.' || ?, ?) END WHERE id = ?").run(isEmpty ? 1 : 0, p.status, p.status, options.open, id);
      return { value: null, rewritten: [projects] };
    }); };
    clear(true, a);
    w.freshMatcher();
    await w.matcher.round();
    expect([w.started(on), w.members(on)]).toEqual([[], [a]]);
    w.change(a, { [p.name]: 'A' });
    await w.matcher.round();
    expect(w.started(on)).toEqual([]);
    w.matcher.onCommit = () => {};
    clear(false, a);
    w.freshMatcher();
    await w.matcher.round();
    w.change(a, { [p.status]: null });
    w.change(b, { [p.status]: null });
    await w.matcher.round();
    expect(records(w, on)).toEqual([a, b]);
  });
  it('is only looked for where something changed', async () => {
    const w = matchingWorld();
    w.project({ [p.status]: options.open });
    const on = w.on(matches(where(p.status, 'is', options.open)));
    w.store.structure(baseId, () => ({ value: null }));
    w.db.prepare('DELETE FROM automation_members').run();
    w.freshMatcher();
    await w.matcher.round();
    expect(w.members(on)).toEqual([]);
  });
});

describe('a fault with one automation', () => {
  it('keeps no other from its midnight, its start or its refill, and is written down once a day', async () => {
    const w = matchingWorld();
    const [broken, fine] = [w.on(overdue), w.on(overdue)];
    const a = w.project({ [p.name]: 'A', [more.due]: '2026-12-25' });
    await w.matcher.round();
    const faults: unknown[] = [];
    const damaged = (path: string, value: string) => { w.db.prepare("UPDATE automation_versions SET definition = json_set(definition, ?, json(?)) WHERE automation_id = ?").run(path, value, broken); };
    const start = () => w.matcher = new Matcher({ store: w.store, address: () => '', limits: () => DEFAULT_RUN_SETTINGS, onFault: (error) => { faults.push(error); } });
    // Something the checks before publishing would never let through: it can't even be looked at.
    damaged('$.trigger.filter.items[1]', 'null');
    start();
    w.clock.ms += DAY;
    await w.matcher.clockRound(w.now);
    expect([records(w, fine), faults.length > 0]).toEqual([[a], true]);
    w.store.structure(baseId, () => ({ value: null, rewritten: [projects] }));
    expect(w.members(fine)).toEqual([a]);

    // It can be looked at, and fails with each record.
    damaged('$.trigger.filter.items[1]', JSON.stringify({ fieldId: more.due, operator: 'lt', value: day('today', 'Nowhere/Never') }));
    start();
    const b = w.project({ [p.name]: 'B', [more.due]: '2026-12-26' });
    await w.matcher.round();
    w.clock.ms += DAY;
    const before = w.runs().filter((run) => run['automation_id'] === broken).length;
    await w.matcher.clockRound(w.now);
    await w.matcher.clockRound(w.now);
    expect(records(w, fine)).toEqual([a, b]);
    expect(w.runs().filter((run) => run['automation_id'] === broken).slice(before).map((run) => run['status'])).toEqual(['failed']);
  });
});

describe('the name of a linked record that was taken away', () => {
  it('is the one it had then, although it has another one by now', async () => {
    const w = matchingWorld();
    const acme = w.project({ [p.name]: 'Acme' });
    const [task] = w.create(tasks, { [t.title]: 'T', [t.project]: [acme] });
    const on = w.on({ type: 'cellChanged', tableId: tasks, fieldId: t.project, from: where(t.project, 'contains', 'acme'), to: null });
    updateRecords(w.store, w.full, { tableId: tasks, records: [{ id: task!, fields: { [t.project]: [] } }] });
    w.change(acme, { [p.name]: 'Other' });
    await w.matcher.round();
    expect(w.started(on)).toHaveLength(1);
  });
});
