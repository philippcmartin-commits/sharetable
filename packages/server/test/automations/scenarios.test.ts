import type { Id, OutputRecord, RecordEvent, Step } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { eventsAfter, lastSeq, p, t, tables } from '../records/fixture.ts';
import { create, definition, from, runWorld, say, text, update } from './running.ts';

type RunWorld = ReturnType<typeof runWorld>;
/** Projects stand for months here: one for each name, with a link to every approved task. */
const monthOf = (): Step => create(tables.projects, { [p.name]: text('Month ', from('trigger', 'cells', t.notes)), [p.tasks]: { add: from('trigger', 'id') } }, { uniqueBy: [p.name] });
const approved = (w: RunWorld, count: number, month: (nr: number) => string): { id: Id<'record'>; cells: Record<string, string> }[] =>
  w.create(tables.tasks, ...Array.from({ length: count }, (_, nr) => ({ [t.title]: `T${nr}` }))).map((id, nr) => ({ id, cells: { [t.notes]: month(nr) } }));
const months = (w: RunWorld) => w.db.prepare('SELECT id FROM records WHERE table_id = ? AND deleted_at IS NULL ORDER BY number').all(tables.projects).map((row) => row['id'] as Id<'record'>);

describe('one record for each month', () => {
  it.each([[5, 1], [20, 1], [20, 5]])('%i records approved at once, %i runs side by side: one month with a link to each', async (count, parallelRuns) => {
    const w = runWorld();
    const id = w.steps([monthOf()], { parallelRuns });
    const tasks = approved(w, count, () => '2026-12');
    for (const task of tasks) w.add(id, { recordId: task.id, trigger: task });
    w.runner.wake();
    await w.settled();
    expect(w.runs().map((run) => run['status'])).toEqual(Array(count).fill('succeeded'));
    const [month, ...others] = months(w);
    expect(others).toEqual([]);
    // Runs side by side may overtake each other. One after the other they keep the order of the queue.
    const inOrder = <T>(list: T[]): T[] => (parallelRuns === 1 ? list : [...list].sort());
    expect(inOrder(w.cell(tables.projects, month!, p.tasks) as string[])).toEqual(inOrder(tasks.map((task) => task.id)));
    expect(w.cell(tables.projects, month!, p.count)).toBe(count);
    const made = w.runs().map((run) => (w.result(run['id'] as Id<'run'>).steps[0]?.output as { created: boolean }).created);
    expect(made.filter(Boolean)).toEqual([true]);
    if (parallelRuns === 1) expect(made[0]).toBe(true);
  });
  it('makes one also if two automations do it at the same time', async () => {
    const w = runWorld();
    const tasks = approved(w, 6, (nr) => `2026-0${1 + (nr % 2)}`);
    const automations = [w.steps([monthOf()]), w.steps([monthOf()])];
    tasks.forEach((task, nr) => w.add(automations[nr % 3 === 0 ? 0 : 1]!, { recordId: task.id, trigger: task }));
    w.runner.wake();
    await w.settled();
    const found = months(w).map((id) => [w.cell(tables.projects, id, p.name), (w.cell(tables.projects, id, p.tasks) as string[]).length]);
    expect(found.sort()).toEqual([['Month 2026-01', 3], ['Month 2026-02', 3]]);
  });
  it('writes the other fields of one that is there only if the step says so', async () => {
    const w = runWorld();
    const [month = 'rec'] = w.create(tables.projects, { [p.name]: 'Month 2026-12', [p.budget]: 7 });
    const [task] = approved(w, 1, () => '2026-12');
    const step = (whenExists: 'addOnly' | 'update' | 'keep') => create(tables.projects, { [p.name]: say('Month 2026-12'), [p.budget]: say(9), [p.tasks]: { add: from('trigger', 'id') } }, { uniqueBy: [p.name], whenExists });
    expect((await w.go([step('keep')], task)).steps[0]?.output).toMatchObject({ id: month, created: false });
    expect([w.cell(tables.projects, month, p.budget), w.cell(tables.projects, month, p.tasks)]).toEqual([7, null]);
    expect((await w.go([step('addOnly')], task)).status).toBe('succeeded');
    expect([w.cell(tables.projects, month, p.budget), w.cell(tables.projects, month, p.tasks)]).toEqual([7, [task!.id]]);
    await w.go([step('update')], task);
    expect([w.cell(tables.projects, month, p.budget), w.cell(tables.projects, month, p.tasks)]).toEqual([9, [task!.id]]);
    expect(months(w)).toEqual([month]);
  });
  it('fails without a key or with several that fit', async () => {
    const w = runWorld();
    const keyed = create(tables.projects, { [p.name]: from('trigger', 'cells', t.notes) }, { uniqueBy: [p.name] });
    expect((await w.go([keyed], { cells: {} })).steps[0]).toMatchObject({ status: 'failed', error: expect.stringContaining('“name”') as string });
    w.create(tables.projects, { [p.name]: 'Same' }, { [p.name]: 'Same' });
    expect((await w.go([keyed], { cells: { [t.notes]: 'Same' } })).status).toBe('failed');
    expect(months(w)).toHaveLength(2);
  });
});

describe('runs that touch each other', () => {
  it('loses no link when two automations add to the same field', async () => {
    const w = runWorld();
    const [project = 'rec'] = w.create(tables.projects, { [p.name]: 'A' });
    const tasks = approved(w, 40, () => '');
    const adds = () => w.steps([update(tables.projects, say(project), { [p.tasks]: { add: from('trigger', 'id') } })], { parallelRuns: 3 });
    const automations = [adds(), adds()];
    tasks.forEach((task, nr) => w.add(automations[nr % 2]!, { recordId: task.id, trigger: task }));
    w.runner.wake();
    await w.settled();
    expect([...w.cell(tables.projects, project, p.tasks) as string[]].sort()).toEqual(tasks.map((task) => task.id).sort());
  });
  it('ends a chain of automations that start each other', async () => {
    const w = runWorld();
    // Every new project makes another one. This stands for the matcher: each event adds the next run with its cause.
    const id = w.steps([create(tables.projects, { [p.name]: say('Again') })]);
    const before = lastSeq(w.db);
    let nr = 0;
    w.store.onCommit(({ events }) => {
      for (const event of events as RecordEvent[]) if (event.kind === 'recordCreated') w.add(id, { startKey: `event:${nr += 1}`, recordId: event.recordId, cause: event.cause });
      w.runner.wake();
    });
    w.add(id);
    w.runner.wake();
    await w.settled();
    const runs = w.runs();
    expect(runs.length).toBeGreaterThan(2);
    expect(runs.map((run) => run['depth'])).toEqual(runs.map((_, depth) => depth));
    expect(runs.at(-1)).toMatchObject({ status: 'stoppedLoop', error: expect.stringMatching(/^Stopped, because \d+ automations have started each other in a row: A, A/) as string });
    // All others ran, and each event carries its place in the chain.
    expect(runs.slice(0, -1).every((run) => run['status'] === 'succeeded')).toBe(true);
    expect(eventsAfter(w.db, before).map(({ cause }) => cause.automation?.depth)).toEqual(runs.slice(0, -1).map((_, depth) => depth));
  });
  it('uses the version it was started with, also when a newer one is published meanwhile', async () => {
    const w = runWorld();
    const id = w.steps([create(tables.projects, { [p.name]: say('First') })]);
    const run = w.add(id);
    w.db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 2, ?, 'published', 't')").run(id, JSON.stringify(definition([])));
    w.db.prepare('UPDATE automations SET live_version = 2 WHERE id = ?').run(id);
    w.runner.wake();
    await w.settled();
    expect((w.result(run).steps[0]?.output as OutputRecord).cells[p.name]).toBe('First');
  });
});
