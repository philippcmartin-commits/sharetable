import type { Id, Step, Trigger } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { updateRecords } from '../../src/data/records/write.ts';
import { p, t, tables } from '../records/fixture.ts';
import { matchingWorld } from './matching.ts';
import { create, definition, from, nextTurn, runnerFor, say, text } from './running.ts';

/** Events, matcher, queue and runner, connected like in the server and with the real calculation. */
function wholeWorld() {
  const w = matchingWorld();
  const runner = runnerFor(w.store, w.errors);
  const round = async () => { await w.matcher.round(); runner.wake(); };
  w.store.onCommit(({ events }) => { if (events.length > 0) void round(); });
  return Object.assign(w, {
    switchedOn(trigger: Trigger, steps: Step[]): Id<'automation'> {
      const id = w.automation('A', { ...definition(steps), trigger }, { state: 'off' });
      w.set(id, 'on');
      return id;
    },
    async quiet() {
      const busy = () => w.waiting() > 0 || w.runs().some((run) => run['status'] === 'queued' || run['status'] === 'running');
      await round();
      for (let calm = 0, turns = 0; calm < 20; turns += 1) {
        if (turns > 100_000) throw new Error('It never gets quiet');
        await nextTurn();
        calm = busy() ? 0 : calm + 1;
      }
    },
  });
}
const idsIn = (w: ReturnType<typeof wholeWorld>, table: Id<'table'>) => w.db.prepare('SELECT id FROM records WHERE table_id = ? AND deleted_at IS NULL ORDER BY number').all(table).map((row) => row['id'] as Id<'record'>);

describe('from an event to the finished run', () => {
  it('makes one month record with 20 links when 20 entries are approved in one go', async () => {
    const w = wholeWorld();
    w.switchedOn({ type: 'recordMatches', tableId: tables.tasks, filter: { match: 'all', items: [{ fieldId: t.notes, operator: 'is', value: 'approved' }] } },
      [create(tables.projects, { [p.name]: text('Month ', from('trigger', 'cells', t.title)), [p.tasks]: { add: from('trigger', 'id') } }, { uniqueBy: [p.name] })]);
    const entries = w.create(tables.tasks, ...Array.from({ length: 20 }, () => ({ [t.title]: '2026-12' })));
    await w.quiet();
    expect(w.runs()).toEqual([]);
    updateRecords(w.store, w.full, { tableId: tables.tasks, records: entries.map((id) => ({ id, fields: { [t.notes]: 'approved' } })) });
    await w.quiet();
    expect(w.runs().map((run) => [run['status'], run['error']])).toEqual(Array(20).fill(['succeeded', null]));
    const months = idsIn(w, tables.projects);
    expect(months).toHaveLength(1);
    expect([w.cell(tables.projects, months[0]!, p.name), w.cell(tables.projects, months[0]!, p.count)]).toEqual(['Month 2026-12', 20]);
    expect([...w.cell(tables.projects, months[0]!, p.tasks) as string[]].sort()).toEqual([...entries].sort());
    expect(w.errors).toEqual([]);
  });
  it('ends when an automation starts itself', async () => {
    const w = wholeWorld();
    const id = w.switchedOn({ type: 'recordCreated', tableId: tables.projects }, [create(tables.projects, { [p.name]: say('Again') })]);
    w.project({ [p.name]: 'First' });
    await w.quiet();
    const runs = w.runs();
    expect(runs.at(-1)).toMatchObject({ automation_id: id, status: 'stoppedLoop' });
    expect(runs.slice(0, -1).every((run) => run['status'] === 'succeeded')).toBe(true);
    expect(idsIn(w, tables.projects)).toHaveLength(runs.length);
  });
});
