import { setImmediate } from 'node:timers/promises';
import type { FilterGroup, Id, Operator, Trigger } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { recalculateByClock } from '../../src/data/calculation/clock.ts';
import { baseId, options, p, tables } from '../records/fixture.ts';
import { all, DAY, day, grid, matchingWorld, more } from './matching.ts';
import type { MatchingWorld } from './matching.ts';
import { MINUTE } from './world.ts';

const { projects } = tables;
const due = (operator: Operator, zone: string): FilterGroup => all({ fieldId: more.due, operator, value: day('today', zone) });
const matches = (filter: FilterGroup): Trigger => ({ type: 'recordMatches', tableId: projects, filter });
/** Every five minutes, as the server does it. */
async function pass(w: MatchingWorld, until: string): Promise<void> {
  while (w.clock.ms < Date.parse(until)) {
    w.clock.ms += 5 * MINUTE;
    await w.matcher.clockRound(w.now);
  }
}
const times = (w: MatchingWorld, on: Id<'automation'>) => w.runs().filter((row) => row['automation_id'] === on).map((row) => [row['record_id'], row['queued_at']]);
const iso = (text: string) => new Date(text).toISOString();

describe('conditions that depend on the time', () => {
  it('overdue: after midnight in the zone of the condition, once, although nobody edited anything (test C)', async () => {
    const w = matchingWorld();
    w.clock.ms = Date.parse('2026-12-25T12:00:00Z');
    const a = w.project({ [more.due]: '2026-12-25' });
    const [mexico, berlin] = [w.on(matches(due('lt', 'America/Mexico_City'))), w.on({ type: 'recordEntersView', tableId: projects, viewId: w.view(due('lt', 'Europe/Berlin')) })];
    await pass(w, '2026-12-27T12:00:00Z');
    expect(times(w, berlin)).toEqual([[a, iso('2026-12-25T23:00Z')]]);
    expect(times(w, mexico)).toEqual([[a, iso('2026-12-26T06:00Z')]]);
    expect(w.started(mexico)[0]).toMatchObject({ key: `clock:${iso('2026-12-26T06:00Z')}:${a}`, cause: { via: 'clock' }, data: { id: a, actingUser: null, cells: { [more.due]: '2026-12-25' } } });
  });
  it('the days on which the clocks change, in both directions', async () => {
    for (const [first, second, start, end] of [['2026-03-28', '2026-03-29', '2026-03-28T23:00Z', '2026-03-29T22:00Z'], ['2026-10-24', '2026-10-25', '2026-10-24T22:00Z', '2026-10-25T23:00Z']] as const) {
      const w = matchingWorld();
      w.clock.ms = Date.parse(`${first}T12:00:00Z`);
      const [a, b] = [w.project({ [more.due]: first }), w.project({ [more.due]: second })];
      const [overdue, today] = [w.on(matches(due('lt', 'Europe/Berlin'))), w.on(matches(due('is', 'Europe/Berlin')))];
      expect(w.members(today)).toEqual([a]);
      await pass(w, new Date(Date.parse(end) + DAY).toISOString());
      expect(times(w, overdue)).toEqual([[a, iso(start)], [b, iso(end)]]);
      expect(times(w, today)).toEqual([[b, iso(start)]]);
      expect(w.members(today)).toEqual([]);
    }
  });
  it('an edit after midnight and before the round starts one run, not two', async () => {
    const w = matchingWorld();
    const a = w.project({ [more.due]: '2026-12-25' });
    const on = w.on(matches(due('lt', 'UTC')));
    await w.matcher.clockRound(w.now);
    w.clock.ms = Date.parse('2026-12-26T00:02:00Z');
    w.change(a, { [p.name]: 'A' });
    await w.matcher.clockRound(w.now);
    expect(w.started(on).map(({ key }) => key.split(':')[0])).toEqual(['event']);
  });
  it('an edit while the round is running keeps its person', async () => {
    const w = matchingWorld();
    const a = w.project({ [more.due]: '2026-12-25' });
    const on = w.on(matches(due('lt', 'UTC')));
    w.clock.ms = Date.parse('2026-12-26T00:00:00Z');
    const round = w.matcher.clockRound(w.now);
    await setImmediate();
    w.change(a, { [p.name]: 'A' });
    expect(w.waiting()).toBe(1);
    await round;
    expect(w.started(on)).toMatchObject([{ cause: { via: 'app' }, data: { actingUser: { name: 'Ada' } } }]);
  });
  it('an edit from before midnight is judged by its own day, also if it is read later', async () => {
    const w = matchingWorld();
    const on = w.on(matches(due('is', 'UTC')));
    const a = w.project({ [more.due]: '2026-12-25' });
    w.clock.ms += DAY;
    w.change(a, { [more.due]: '2026-12-26' });
    await w.matcher.clockRound(w.now);
    expect(w.started(on).map(({ key, data }) => [key.split(':')[0], data.cells?.[more.due]])).toEqual([['event', '2026-12-25']]);
    w.clock.ms += DAY;
    await w.matcher.clockRound(w.now);
    expect([w.started(on).length, w.members(on)]).toEqual([1, []]);
  });
  it('the server was off over midnight, or the filter changes before the first round of the day: nothing is lost', async () => {
    const w = matchingWorld();
    const [a, b] = [w.project({ [more.due]: '2026-12-25' }), w.project({ [more.due]: '2026-12-25' })];
    const viewId = w.view(due('lt', 'UTC'));
    const [on, inView] = [w.on(matches(due('lt', 'UTC'))), w.on({ type: 'recordEntersView', tableId: projects, viewId })];
    w.freshMatcher();
    w.clock.ms += 3 * DAY;
    w.matcher.switching(baseId, [inView], () => { w.db.prepare('UPDATE views SET config = ? WHERE id = ?').run(JSON.stringify(grid(null)), viewId); });
    expect(w.started(inView).map(({ record }) => record)).toEqual([a, b]);
    await w.matcher.clockRound(w.now);
    await w.matcher.clockRound(w.now);
    expect([on, inView].map((id) => w.started(id).map(({ record }) => record))).toEqual([[a, b], [a, b]]);
  });
  it('switching on after midnight starts nothing for records that are overdue already', async () => {
    const w = matchingWorld();
    w.project({ [more.due]: '2026-12-24' });
    const on = w.on(matches(due('lt', 'UTC')));
    await w.matcher.clockRound(w.now);
    expect([w.started(on), w.members(on).length]).toEqual([[], 1]);
  });
  it('a formula with NOW() reaches its limit once', async () => {
    const w = matchingWorld();
    const on = w.on(matches(all({ fieldId: more.clock, operator: 'gte', value: 10 })));
    const a = w.project({});
    for (let minutes = 5; minutes <= 20; minutes += 5) {
      w.clock.ms += 5 * MINUTE;
      await recalculateByClock(w.store, baseId, w.now - 5 * MINUTE, w.now);
      await w.matcher.clockRound(w.now);
    }
    expect(w.started(on).map(({ record, data }) => [record, data.cells?.[more.clock]])).toEqual([[a, 10]]);
  });
  it('looks only at automations with such a condition', async () => {
    const w = matchingWorld();
    w.project({ [p.status]: options.done });
    const on = w.on(matches(all({ fieldId: p.status, operator: 'is', value: options.done })));
    // Would be put right by a look at the table.
    w.db.prepare('DELETE FROM automation_members').run();
    w.freshMatcher();
    w.clock.ms += DAY;
    await w.matcher.clockRound(w.now);
    expect([w.started(on), w.members(on)]).toEqual([[], []]);
  });
});
