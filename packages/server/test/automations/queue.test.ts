import { DEFAULT_RUN_SETTINGS, newId } from '@sharetable/shared';
import type { Cause, Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { enqueue } from '../../src/data/automations/queue.ts';
import type { NewRun } from '../../src/data/automations/queue.ts';
import { liveAutomations } from '../../src/data/automations/rows.ts';
import { MINUTE, automationWorld } from './world.ts';

const person: Cause = { userId: null, via: 'app' };
const limits = { ...DEFAULT_RUN_SETTINGS, maxChainLength: 3, maxRunsPerRecordPerMinute: 4 };

describe('the queue of runs', () => {
  it('takes the same cause only once, and in order', () => {
    const w = automationWorld();
    const id = w.automation('Invoice');
    const run = (seq: number): NewRun => ({ automationId: id, version: 1, startKey: `event:${seq}`, eventSeq: seq, trigger: {}, cause: person });
    const [first, again, second] = [enqueue(w.db, w.now, limits, run(1)), enqueue(w.db, w.now, limits, run(1)), enqueue(w.db, w.now, limits, run(2))];
    expect([first?.status, again, second?.status]).toEqual(['queued', null, 'queued']);
    expect(w.runs().map((row) => row['start_key'])).toEqual(['event:1', 'event:2']);
  });
  it('stops a chain that is too long and names it', () => {
    const w = automationWorld();
    const [one, two] = [w.automation('Status'), w.automation('Reminder')];
    let cause = person;
    const seen: (string | undefined)[] = [];
    for (let depth = 0; depth < 4; depth += 1) {
      const automationId = depth % 2 === 0 ? one : two;
      const run = enqueue(w.db, w.now, limits, { automationId, version: 1, startKey: `event:${depth}`, trigger: {}, cause });
      seen.push(run?.status);
      if (run) cause = { userId: null, via: 'automation', automation: { automationId, runId: run.id, depth } };
    }
    expect(seen).toEqual(['queued', 'queued', 'queued', 'stoppedLoop']);
    expect(w.runs().at(-1)).toMatchObject({ error: 'Stopped, because 3 automations have started each other in a row: Status, Reminder, Status, Reminder', finished_at: expect.any(String) as string });
  });
  it('pauses an automation that one record starts too often, but not because of others, tests or an older minute', () => {
    const w = automationWorld();
    const id = w.automation('Echo');
    const [record, other] = [newId('record'), newId('record')];
    let seq = 0;
    const add = (recordId: Id<'record'>, at = w.now, more: Partial<NewRun> = {}) => enqueue(w.db, at, limits, { automationId: id, version: 1, startKey: `event:${seq += 1}`, recordId, trigger: {}, cause: person, ...more })?.status;
    expect([add(record, w.now - MINUTE - 1), add(record), add(record), add(record), add(other)]).toEqual(Array(5).fill('queued'));
    expect(add(record)).toBe('queued');
    expect(liveAutomations(w.db)).toHaveLength(1);
    expect(add(record)).toBeUndefined();
    expect([w.state(id), liveAutomations(w.db)]).toEqual([{ state: 'pausedLoop', state_reason: expect.stringContaining('4 times within a minute') as string }, []]);
    // Paused is paused, also for a record that did nothing.
    expect(add(other)).toBeUndefined();
    expect(add(record, w.now, { test: { onlyStep: null, earlier: null } })).toBe('queued');
  });
  it('writes a missed time down without running it, or runs it late', () => {
    const w = automationWorld();
    const id = w.automation('Monday');
    const add = (startKey: NewRun['startKey'], missed: 'skip' | 'runLate') => enqueue(w.db, w.now, limits, { automationId: id, version: 1, startKey, trigger: {}, cause: person, missed })?.status;
    expect([add('planned:a', 'skip'), add('planned:b', 'runLate')]).toEqual(['skippedMissed', 'queued']);
    expect(w.runs().map((row) => row['late'])).toEqual([0, 1]);
  });
});
