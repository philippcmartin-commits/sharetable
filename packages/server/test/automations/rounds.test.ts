import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { DEFAULT_RUN_SETTINGS } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { Matcher } from '../../src/automation/matching/matcher.ts';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import { createRecords } from '../../src/data/records/write.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { openDatabase } from '../../src/db/open.ts';
import { baseId, options, p, t, tables, where } from '../records/fixture.ts';
import { matchingWorld } from './matching.ts';
import type { MatchingWorld } from './matching.ts';

const { projects, tasks } = tables;
const paste = (w: MatchingWorld, count: number) => createRecords(w.store, w.full, { tableId: projects, records: Array.from({ length: count }, (_, i) => ({ fields: { [p.name]: `Row ${i}`, [p.status]: options.done } })) }).records.map(({ id }) => id);
const records = (w: MatchingWorld, on: Id<'automation'>) => w.started(on).map(({ record }) => record);

describe('rounds', () => {
  it('a crash between two slices loses nothing and starts nothing twice', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'sharetable-matching-'));
    try {
      const file = join(folder, 'work.db');
      const w = matchingWorld({ file });
      const [created, done] = [w.on({ type: 'recordCreated', tableId: projects }), w.on({ type: 'recordMatches', tableId: projects, filter: where(p.status, 'is', options.done) })];
      const ids = paste(w, 1500);
      // Asked at the start of each slice, and once before the first.
      let slices = 0;
      const crashing = new Matcher({ onFault: (error) => { throw error; }, store: w.store, address: () => '', limits: () => { if ((slices += 1) > 3) throw new Error('power cut'); return DEFAULT_RUN_SETTINGS; } });
      await expect(crashing.round()).rejects.toThrow('power cut');
      const before = w.started(created).length;
      expect(before).toBeGreaterThan(0);
      expect(before).toBeLessThan(1500);
      expect([w.started(done).length, w.waiting(), w.members(done).length]).toEqual([before, 1500 - before, before]);
      w.db.close();

      const db = openDatabase(file);
      const store = new RecordStore({ db, clock: () => w.now, recalculate, maxRecordsInMemory: 100_000, onListenerError: (error) => { throw error; } });
      await new Matcher({ onFault: (error) => { throw error; }, store, address: () => '', limits: () => DEFAULT_RUN_SETTINGS }).round();
      for (const on of [created, done]) expect(db.prepare('SELECT record_id FROM runs WHERE automation_id = ? ORDER BY seq').all(on).map((row) => row['record_id'])).toEqual(ids);
      db.close();
    } finally { rmSync(folder, { recursive: true, force: true }); }
  });
  it('others get their turn, and what they save in between is read in the same round', async () => {
    const w = matchingWorld();
    const on = w.on({ type: 'recordCreated', tableId: projects });
    const ids = paste(w, 1500);
    const round = w.matcher.round();
    expect(w.matcher.round()).toBe(round);
    while (w.started(on).length === 0) await setImmediate();
    expect(w.waiting()).toBeGreaterThan(0);
    ids.push(w.project({}));
    await round;
    expect([records(w, on), w.waiting()]).toEqual([ids, 0]);
    // A new one after the end.
    ids.push(w.project({}));
    await w.matcher.round();
    expect(records(w, on)).toEqual(ids);
  });
  it('a failed round can be repeated', async () => {
    const w = matchingWorld();
    const on = w.on({ type: 'recordCreated', tableId: projects });
    w.project({});
    let isBroken = true;
    const matcher = new Matcher({ onFault: (error) => { throw error; }, store: w.store, address: () => '', limits: () => { if (isBroken) throw new Error('no'); return DEFAULT_RUN_SETTINGS; } });
    await expect(matcher.round()).rejects.toThrow('no');
    isBroken = false;
    await matcher.round();
    expect(w.started(on)).toHaveLength(1);
  });
  it('a fault with one automation is written down for it, and all others go on', async () => {
    const w = matchingWorld();
    const [broken, fine] = [w.on({ type: 'recordMatches', tableId: projects, filter: where(p.status, 'is', options.done) }), w.on({ type: 'recordCreated', tableId: projects })];
    // Something the checks before publishing would never let through.
    w.db.prepare("UPDATE automation_versions SET definition = json_set(definition, '$.trigger.type', 'nonsense') WHERE automation_id = ?").run(broken);
    const faults: unknown[] = [];
    const [a, b] = [w.project({ [p.status]: options.done }), w.project({})];
    await new Matcher({ store: w.store, address: () => '', limits: () => DEFAULT_RUN_SETTINGS, onFault: (error) => { faults.push(error); } }).round();
    expect([records(w, fine), w.waiting(), faults.length]).toEqual([[a, b], 0, 2]);
    expect(w.runs().filter((run) => run['automation_id'] === broken).map((run) => [run['status'], run['record_id'], run['finished_at'] !== null])).toEqual([['failed', a, true], ['failed', b, true]]);
  });
  it('an event keeps the record only if an automation waits for this kind of event', () => {
    const w = matchingWorld();
    const id = w.project({ [p.name]: 'A' });
    w.on({ type: 'buttonClicked', tableId: projects });
    w.change(id, { [p.name]: 'B' });
    w.project({ [p.name]: 'C' });
    expect(w.waiting()).toBe(0);
    w.on({ type: 'recordUpdated', tableId: projects, viewId: null, fieldIds: 'all' });
    w.change(id, { [p.name]: 'D' });
    expect(w.waiting()).toBe(1);
  });
  it('a table without automations leaves nothing to read', async () => {
    const w = matchingWorld();
    w.on({ type: 'recordCreated', tableId: projects });
    w.create(tasks, { [t.title]: 'T' });
    expect(w.waiting()).toBe(0);
  });
  it('a loop pauses the automation, and resuming starts nothing that happened before', async () => {
    const w = matchingWorld();
    w.limits.maxRunsPerRecordPerMinute = 3;
    const on = w.on({ type: 'recordUpdated', tableId: projects, fieldIds: 'all', viewId: null });
    const a = w.project({});
    for (let i = 0; i < 6; i += 1) w.change(a, { [p.budget]: i + 1 });
    await w.matcher.round();
    expect([w.started(on).length, w.state(on)?.['state'], w.waiting()]).toEqual([3, 'pausedLoop', 0]);
    w.matcher.switching(baseId, [on], () => { w.db.prepare("UPDATE automations SET state = 'on' WHERE id = ?").run(on); });
    await w.matcher.round();
    expect(w.started(on)).toHaveLength(3);
  });
});
