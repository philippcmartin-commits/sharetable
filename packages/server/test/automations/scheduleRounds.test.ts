import { DEFAULT_RUN_SETTINGS } from '@sharetable/shared';
import type { AutomationDefinition, Id, Schedule, TriggerData } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { planAgain, prepareSchedule, scheduleRound, untilNext } from '../../src/automation/schedule/rounds.ts';
import { forget } from '../../src/data/automations/schedules.ts';
import { baseId } from '../records/fixture.ts';
import { MINUTE, automationWorld } from './world.ts';

const HOUR = 60 * MINUTE;
const START = '2026-12-01T00:00:00.000Z';
const hourly: Schedule = { every: 'hours', step: 1, start: START };
const everyMinute: Schedule = { every: 'minutes', step: 1, start: START };
const daily: Schedule = { every: 'days', step: 1, start: START, times: [{ hour: 6, minute: 0 }], timeZone: 'Europe/Berlin' };

/** The clock stands at 2026-12-25 10:00 UTC, a Friday. */
function office() {
  const w = automationWorld();
  const faults: unknown[] = [];
  const definitionOf = (schedule: Schedule, missed: 'runOnceLate' | 'skip'): AutomationDefinition => ({ trigger: { type: 'schedule', schedule, missed }, steps: [] });
  return Object.assign(w, {
    faults,
    plan(name: string, schedule: Schedule, missed: 'runOnceLate' | 'skip' = 'runOnceLate') {
      const definition = definitionOf(schedule, missed);
      const id = w.automation(name, definition);
      prepareSchedule(w.db, { id, definition }, w.clock.ms);
      return id;
    },
    prepare(id: Id<'automation'>, schedule: Schedule) { prepareSchedule(w.db, { id, definition: definitionOf(schedule, 'runOnceLate') }, w.clock.ms); },
    /** Moves the clock and does one round. */
    at(time: string) { w.clock.ms = Date.parse(time); return scheduleRound(w.store, DEFAULT_RUN_SETTINGS, (error) => faults.push(error)); },
    history: () => w.runs().map((row) => [(JSON.parse(String(row['trigger_data'])) as TriggerData).schedule?.plannedFor.slice(5, 16), row['late'] === 1 ? 'late' : row['status']]),
    next: (id: Id<'automation'>) => w.db.prepare('SELECT next_at FROM schedules WHERE automation_id = ?').get(id)?.['next_at'],
  });
}

describe('a round of the schedules', () => {
  it('starts what is due, once, and says when it was planned and when the next one comes', () => {
    const w = office();
    const id = w.plan('Report', hourly);
    expect([w.at('2026-12-25T10:59:59.999Z'), w.runs().length]).toEqual([false, 0]);
    expect([w.at('2026-12-25T11:00:00.020Z'), w.at('2026-12-25T11:00:00.030Z'), w.runs().length]).toEqual([true, false, 1]);
    const [run] = w.runs();
    expect(run).toMatchObject({ automation_id: id, version: 1, start_key: 'planned:2026-12-25T11:00:00.000Z', status: 'queued', late: 0, record_id: null, depth: 0 });
    expect(JSON.parse(String(run?.['cause']))).toEqual({ userId: null, via: 'system' });
    expect(JSON.parse(String(run?.['trigger_data']))).toEqual({ schedule: { plannedFor: '2026-12-25T11:00:00.000Z', startedAt: '2026-12-25T11:00:00.020Z', next: '2026-12-25T12:00:00.000Z' } });
    expect(w.next(id)).toBe('2026-12-25T12:00:00.000Z');
  });
  it('starts the oldest first, and one that comes once has no next time', () => {
    const w = office();
    const once = w.plan('Once', { every: 'once', at: '2026-12-25T11:01:00.000Z' });
    w.plan('Report', hourly);
    w.at('2026-12-25T11:01:30Z');
    expect(w.history()).toEqual([['12-25T11:00', 'queued'], ['12-25T11:01', 'queued']]);
    expect(w.next(once)).toBeNull();
    w.at('2026-12-26T00:00:00Z');
    expect(w.runs().filter((row) => row['automation_id'] === once)).toHaveLength(1);
  });
  it('counts two minutes as on time, and gives each time in them its run', () => {
    const w = office();
    w.plan('Pulse', everyMinute);
    w.at('2026-12-25T10:03:00Z');
    expect(w.history()).toEqual([['12-25T10:01', 'queued'], ['12-25T10:02', 'queued'], ['12-25T10:03', 'queued']]);
  });
});

describe('after a sleep', () => {
  it.each([['runOnceLate', 'late'], ['skip', 'skippedMissed']] as const)('of three days, set to %s: one entry for the last missed time', (missed, shown) => {
    const w = office();
    const id = w.plan('Morning', daily, missed);
    // 26, 27 and 28 December at 05:00 UTC were missed.
    expect(w.at('2026-12-28T10:00:00Z')).toBe(missed === 'runOnceLate');
    expect(w.history()).toEqual([['12-28T05:00', shown]]);
    expect(w.next(id)).toBe('2026-12-29T05:00:00.000Z');
    w.at('2026-12-28T10:01:00Z');
    expect(w.runs()).toHaveLength(1);
    w.at('2026-12-29T05:00:00Z');
    expect(w.history().at(-1)).toEqual(['12-29T05:00', 'queued']);
  });
  it.each([['hourly', hourly], ['every minute', everyMinute]] as const)('of nine hours, %s: one late run in all, also for a time that has just come', (_, schedule) => {
    const w = office();
    const id = w.plan('Report', schedule);
    w.at('2026-12-25T19:00:00Z');
    expect(w.history()).toEqual([['12-25T19:00', 'late']]);
    w.at('2026-12-25T19:00:30Z');
    expect([w.runs().length, w.next(id)]).toEqual([1, schedule === hourly ? '2026-12-25T20:00:00.000Z' : '2026-12-25T19:01:00.000Z']);
  });
  it('of nine hours, set to skip: one entry, and a time that has just come still runs', () => {
    const w = office();
    w.plan('Report', hourly, 'skip');
    w.at('2026-12-25T19:01:00Z');
    expect(w.history()).toEqual([['12-25T18:00', 'skippedMissed'], ['12-25T19:00', 'queued']]);
  });
  it('runs a time that comes only once late as well', () => {
    const w = office();
    w.plan('Once', { every: 'once', at: '2026-12-25T11:00:00.000Z' });
    w.at('2026-12-28T00:00:00Z');
    expect(w.history()).toEqual([['12-25T11:00', 'late']]);
  });
  it('is late from the first moment after two minutes', () => {
    const w = office();
    w.plan('Report', hourly);
    w.at('2026-12-25T11:02:00.000Z');
    w.at('2026-12-25T12:02:00.001Z');
    expect(w.history()).toEqual([['12-25T11:00', 'queued'], ['12-25T12:00', 'late']]);
  });
});

describe('a clock that jumps back', () => {
  it('runs nothing twice, also when the automation is switched off and on meanwhile', () => {
    const w = office();
    const id = w.plan('Report', hourly);
    w.at('2026-12-25T11:00:00Z');
    w.at('2026-12-25T12:00:00Z');
    w.at('2026-12-25T10:30:00Z');
    w.at('2026-12-25T11:00:00Z');
    expect(w.runs()).toHaveLength(2);
    w.clock.ms = Date.parse('2026-12-25T10:30:00Z');
    forget(w.db, id);
    w.prepare(id, hourly);
    expect(w.next(id)).toBe('2026-12-25T11:00:00.000Z');
    for (const time of ['11:00', '12:00', '13:00']) w.at(`2026-12-25T${time}:00Z`);
    expect(w.history()).toEqual([['12-25T11:00', 'queued'], ['12-25T12:00', 'queued'], ['12-25T13:00', 'queued']]);
  });
});

it('a clock that was far ahead for a while: the schedule goes on, and nothing runs twice', () => {
  const w = office();
  const [id, once] = [w.plan('Report', hourly), w.plan('Once', { every: 'once', at: '2026-12-30T00:00:00.000Z' })];
  w.at('2026-12-25T11:00:00Z');
  w.at('2031-01-01T00:00:00Z');
  expect(w.next(id)).toBe('2031-01-01T01:00:00.000Z');
  w.clock.ms = Date.parse('2026-12-25T10:59:00Z');
  planAgain(w.store);
  expect([w.next(id), w.next(once)]).toEqual(['2026-12-25T11:00:00.000Z', null]);
  const before = w.runs().length;
  w.at('2026-12-25T11:00:00Z');
  expect([w.runs().length, w.next(id)]).toEqual([before, '2026-12-25T12:00:00.000Z']);
  w.at('2026-12-25T12:00:00Z');
  expect(w.runs()).toHaveLength(before + 1);
  // With a clock that is right it changes nothing.
  planAgain(w.store);
  expect(w.next(id)).toBe('2026-12-25T13:00:00.000Z');
});

describe('switching', () => {
  it('off and on again: what came in between is neither run nor missed', () => {
    const w = office();
    const id = w.plan('Report', hourly);
    w.db.prepare("UPDATE automations SET state = 'off' WHERE id = ?").run(id);
    forget(w.db, id);
    w.at('2026-12-25T13:30:00Z');
    w.db.prepare("UPDATE automations SET state = 'on' WHERE id = ?").run(id);
    w.prepare(id, hourly);
    w.at('2026-12-25T13:31:00Z');
    expect([w.runs().length, w.next(id)]).toEqual([0, '2026-12-25T14:00:00.000Z']);
  });
  it('never starts one that is off, even if nobody forgot its times', () => {
    const w = office();
    const id = w.plan('Report', hourly);
    w.db.prepare("UPDATE automations SET state = 'off' WHERE id = ?").run(id);
    w.at('2026-12-25T11:00:00Z');
    expect([w.runs().length, w.next(id)]).toEqual([0, undefined]);
  });
  it('to another schedule or another trigger replaces the next time', () => {
    const w = office();
    const id = w.plan('Report', hourly);
    w.prepare(id, daily);
    expect(w.next(id)).toBe('2026-12-26T05:00:00.000Z');
    prepareSchedule(w.db, { id, definition: { trigger: { type: 'buttonClicked', tableId: 'tblAAAAAAAAAAAAAA' as Id<'table'> }, steps: [] } }, w.clock.ms);
    expect(w.next(id)).toBeUndefined();
  });
  it('a base out of the trash goes on with its next time', () => {
    const w = office();
    const id = w.plan('Report', hourly);
    const trash = (at: string | null) => w.db.prepare('UPDATE bases SET deleted_at = ? WHERE id = ?').run(at, baseId);
    trash('2026-12-25T10:30:00.000Z');
    w.at('2026-12-28T10:30:00Z');
    trash(null);
    w.at('2026-12-28T10:31:00Z');
    expect([w.runs().length, w.next(id)]).toEqual([0, '2026-12-28T11:00:00.000Z']);
  });
});

it('a fault with one automation undoes its run, holds up nobody else and is tried again', () => {
  const w = office();
  const [broken, fine] = [w.plan('Broken', hourly), w.plan('Fine', hourly)];
  // Fails after the run was added.
  w.db.exec(`CREATE TRIGGER fault BEFORE UPDATE ON schedules WHEN old.automation_id = '${broken}' BEGIN SELECT RAISE(ABORT, 'disk'); END`);
  w.at('2026-12-25T11:00:00Z');
  expect([w.runs().map((row) => row['automation_id']), w.faults.length]).toEqual([[fine], 1]);
  expect(untilNext(w.db, w.clock.ms)).toBe(1000);
  w.db.exec('DROP TRIGGER fault');
  w.at('2026-12-25T11:00:01Z');
  expect(w.runs().map((row) => row['automation_id'])).toEqual([fine, broken]);
});

it('waits until the next time, but at most a minute', () => {
  const w = office();
  expect(untilNext(w.db, w.clock.ms)).toBe(MINUTE);
  w.plan('Report', hourly);
  expect(untilNext(w.db, w.clock.ms)).toBe(MINUTE);
  expect(untilNext(w.db, w.clock.ms + HOUR - 1500)).toBe(1500);
});
