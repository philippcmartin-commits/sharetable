import { expect, it } from 'vitest';
import { Activity } from '../../src/data/overview/activity.ts';
import { OverviewCounts } from '../../src/data/overview/counts.ts';
import type { CountsParts } from '../../src/data/overview/counts.ts';
import { countRuns } from '../../src/data/overview/runs.ts';
import { createWorld, NOW } from '../access/world.ts';
import { workshop } from '../structure/workshop.ts';

const going = (): void => undefined;
function counting(more: Partial<CountsParts> = {}) {
  const w = workshop();
  const [time, rounds, errors] = [{ ms: 0 }, { count: 0 }, [] as unknown[]];
  const counts = new OverviewCounts({ store: w.store, peopleIn: async () => { rounds.count += 1; return 1; }, runDays: () => 30, onError: (error) => { errors.push(error); }, elapsed: () => time.ms, ...more });
  return { w, time, rounds, errors, counts };
}

it('counts once for however many ask, and gives them the last result meanwhile', async () => {
  const { w, time, rounds, counts } = counting();
  const table = w.table('Projects');
  w.add(table.id);
  expect([counts.ask(), counts.ask()]).toMatchObject([{ content: null, isCounting: true }, { content: null, isCounting: true }]);
  await counts.settled();
  expect(rounds.count).toBe(1);
  w.add(table.id);
  const kept = counts.ask();
  expect([kept.isCounting, kept.content?.tables.get(table.id)?.records, rounds.count]).toEqual([false, 1, 1]);
  time.ms += 10_000;
  const old = counts.ask();
  expect([old.isCounting, old.content?.tables.get(table.id)?.records]).toEqual([true, 1]);
  await counts.settled();
  expect([counts.ask().content?.tables.get(table.id)?.records, rounds.count]).toEqual([2, 2]);
});
it('keeps what took long for longer, but never more than five minutes', async () => {
  const slow = { ms: 1000 };
  const { time, counts } = counting({ peopleIn: async () => { time.ms += slow.ms; return 1; } });
  counts.ask();
  await counts.settled();
  time.ms += 99_000;
  expect(counts.ask().isCounting).toBe(false);
  time.ms += 1000;
  slow.ms = 60_000;
  expect(counts.ask().isCounting).toBe(true);
  await counts.settled();
  time.ms += 299_000;
  expect(counts.ask().isCounting).toBe(false);
  time.ms += 1000;
  expect(counts.ask().isCounting).toBe(true);
  await counts.close();
});
it('counts anew at once when there is another table', async () => {
  const { w, counts } = counting();
  counts.ask();
  await counts.settled();
  const table = w.table('New');
  expect(counts.ask().isCounting).toBe(true);
  await counts.settled();
  expect(counts.ask().content?.tables.get(table.id)?.records).toBe(0);
});
it('counts anew at once when it is about other days or another time zone', async () => {
  const kept = { days: 30 };
  const { w, counts } = counting({ runDays: () => kept.days });
  const table = w.table('Work');
  counts.ask();
  await counts.settled();
  expect(counts.ask().isCounting).toBe(false);
  kept.days = 7;
  expect(counts.ask().isCounting).toBe(true);
  await counts.settled();
  w.store.db.prepare("UPDATE bases SET time_zone = 'Asia/Tokyo' WHERE id = (SELECT base_id FROM tables WHERE id = ?)").run(table.id);
  expect(counts.ask().isCounting).toBe(true);
  await counts.close();
});
it('stops when the server does, and says when something went wrong', async () => {
  const closing = counting();
  closing.counts.ask();
  await closing.counts.close();
  expect([closing.rounds.count, closing.errors, closing.counts.ask()]).toMatchObject([0, [], { content: null, isCounting: false }]);
  const broken = counting({ peopleIn: async () => { throw new Error('No'); } });
  broken.counts.ask();
  await broken.counts.settled();
  expect(broken.errors).toHaveLength(1);
  // It isn't tried again and again while a page asks.
  expect(broken.counts.ask().isCounting).toBe(false);
});

const nowMs = Date.parse(NOW);
function happened(zone = 'Asia/Kolkata') {
  const { db, ...world } = createWorld();
  const base = world.base(world.workspace());
  const table = world.table(base);
  db.prepare('UPDATE bases SET time_zone = ? WHERE id = ?').run(zone, base.id);
  const event = (at: string, cause: object = { userId: 'usrA', via: 'app' }, kind = 'recordUpdated'): void => {
    db.prepare("INSERT INTO events (at, kind, base_id, table_id, record_id, revision, changes, cause) VALUES (?, ?, ?, ?, 'recA', 1, '{}', ?)").run(at, kind, base.id, table.id, JSON.stringify(cause));
  };
  const activity = new Activity();
  const read = async () => {
    await activity.readOn(db, nowMs, going);
    const found = activity.tables.get(table.id);
    return { last: found?.last, days: Object.fromEntries([...found?.days ?? []].map(([day, { changes, comments, by }]) => [day, [changes, comments, Object.fromEntries(by)]])) };
  };
  return { db, base, event, read };
}
it('puts changes on the day that it was in the base, and reads each event once', async () => {
  const { event, read, db, base } = happened();
  event('2026-09-01T00:00:00.000Z');
  event('2026-12-24T18:29:59.999Z');
  // Half past six in the evening is midnight there.
  event('2026-12-24T18:30:00.000Z');
  event('2026-12-24T18:31:00.000Z', { userId: 'usrB', via: 'app' }, 'recordCreated');
  expect(await read()).toEqual({ last: { at: '2026-12-24T18:31:00.000Z', by: 'usrB' }, days: { '2026-12-24': [1, 0, { usrA: 1 }], '2026-12-25': [2, 0, { usrA: 1, usrB: 1 }] } });
  event('2026-12-25T06:00:00.000Z');
  expect((await read()).days['2026-12-25']).toEqual([3, 0, { usrA: 2, usrB: 1 }]);
  expect((await read()).days['2026-12-25']).toEqual([3, 0, { usrA: 2, usrB: 1 }]);
  db.prepare("UPDATE bases SET time_zone = 'UTC' WHERE id = ?").run(base.id);
  expect((await read()).days).toEqual({ '2026-12-24': [3, 0, { usrA: 2, usrB: 1 }], '2026-12-25': [1, 0, { usrA: 1 }] });
});
it('knows days that begin at a quarter of an hour', async () => {
  const { event, read } = happened('Asia/Kathmandu');
  event('2026-12-24T18:14:59.999Z');
  event('2026-12-24T18:15:00.000Z');
  expect((await read()).days).toEqual({ '2026-12-24': [1, 0, { usrA: 1 }], '2026-12-25': [1, 0, { usrA: 1 }] });
});
it('tells automations from people, and leaves out what is no change', async () => {
  const { event, read } = happened();
  event('2026-12-25T01:00:00.000Z', { userId: 'usrA', via: 'automation', automation: { automationId: 'wflA', runId: 'runA', depth: 1 } });
  event('2026-12-25T01:00:01.000Z', { userId: null, via: 'form' }, 'recordCreated');
  event('2026-12-25T01:00:02.000Z', { userId: null, via: 'clock' });
  event('2026-12-25T01:00:03.000Z', undefined, 'linkedNameChanged');
  event('2026-12-25T01:00:04.000Z', undefined, 'buttonClicked');
  event('2026-12-25T01:00:05.000Z', undefined, 'commentCreated');
  expect(await read()).toEqual({ last: { at: '2026-12-25T01:00:01.000Z', by: 'form' }, days: { '2026-12-25': [2, 1, { automation: 1, form: 1 }] } });
});
it('reads more events and runs than fit into one piece, and no run from before', async () => {
  const { db, base, event, read } = happened();
  for (let index = 0; index < 1300; index += 1) event('2026-12-25T01:00:00.000Z');
  expect((await read()).days['2026-12-25']?.[0]).toBe(1300);
  db.prepare("INSERT INTO automations (id, base_id, name, draft, state, position, created_at) VALUES ('wflA', ?, 'A', '{}', 'off', 1, ?)").run(base.id, NOW);
  db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES ('wflA', 1, '{}', 'published', ?)").run(NOW);
  for (let index = 0; index < 1500; index += 1) {
    db.prepare("INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES (?1, 'wflA', 1, ?1, '{}', '{}', ?2, ?3)").run(`run${index}`, index % 5 ? 'succeeded' : 'interrupted', index < 100 ? '2026-10-01T00:00:00.000Z' : '2026-12-20T00:00:00.000Z');
  }
  expect([...await countRuns(db, '2026-11-25T00:00:00.000Z', going)]).toEqual([['wflA', { runs: 1400, failed: 280 }]]);
});
