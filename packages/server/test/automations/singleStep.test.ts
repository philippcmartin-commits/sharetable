import { newId } from '@sharetable/shared';
import type { Id, OutputRecord, Step } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { p, t, tables } from '../records/fixture.ts';
import { call, create, from, item, runWorld, say, step, text } from './running.ts';

const loop = newId('step');
function automation(): { steps: Step[]; all: Step; inner: Step; second: Step; choice: Step } {
  const all = step({ type: 'findRecords', tableId: tables.projects, limit: 1000, by: { kind: 'conditions', filter: { match: 'all', items: [] } } });
  const inner = create(tables.tasks, { [t.title]: item(loop, 'cells', p.name) });
  const second = create(tables.tasks, { [t.title]: text('After ', from(inner.id as Id<'step'>, 'cells', t.title), ' of ', call('length', from(all.id as Id<'step'>, 'records'))) });
  const choice = step({ type: 'conditional', branches: [{ name: '', description: '', when: { match: 'all', items: [{ left: item(loop, 'id'), operator: 'isEmpty' }] }, steps: [second] }] });
  return { steps: [all, step({ type: 'repeat', items: from(all.id as Id<'step'>, 'records'), steps: [inner, choice] }, loop)], all, inner, second, choice };
}
/** Runs all of it as a test, or one step of it. */
function world(names: string[]) {
  const w = runWorld();
  w.create(tables.projects, ...names.map((name) => ({ [p.name]: name })));
  const made = automation();
  const id = w.steps(made.steps);
  const asTest = (kind: 'test' | 'published') => w.db.prepare('UPDATE automation_versions SET kind = ?').run(kind);
  asTest('test');
  const run = async (onlyStep: Id<'step'> | null, earlier: Id<'run'> | null = null) => { const one = w.add(id, { test: { onlyStep, earlier } }); w.runner.wake(); await w.settled(); return w.result(one); };
  return { ...made, w, asTest, run };
}
const titleOf = (step: { output: unknown } | undefined): unknown => (step?.output as OutputRecord).cells[t.title];

describe('the test of a single step', () => {
  it('takes the values of the steps before from the earlier run, and the first item of the list', async () => {
    const { run, inner, second, w } = world(['A', 'B']);
    const whole = await run(null);
    expect(whole).toMatchObject({ status: 'succeeded', steps: Array(6).fill({}) });
    // The values are from then, not from now.
    w.db.exec("UPDATE run_steps SET output = replace(output, '\"A\"', '\"Then\"')");
    const one = await run(inner.id as Id<'step'>, whole.id);
    expect(one.steps.map(({ path }) => path)).toEqual([`${loop}/0/${inner.id}`]);
    expect(titleOf(one.steps[0])).toBe('Then');
    // Inside a branch, whatever its conditions say.
    expect(titleOf((await run(second.id as Id<'step'>, whole.id)).steps[0])).toBe('After Then of 2');
  });
  it('tests a whole group with one item', async () => {
    const { run } = world(['A', 'B', 'C']);
    const group = await run(loop, (await run(null)).id);
    expect([group.steps[0]?.output, group.steps.length]).toEqual([{ processed: 1 }, 3]);
  });
  it('says what is missing', async () => {
    const { run, inner } = world([]);
    expect((await run(inner.id as Id<'step'>)).steps[0]?.error).toMatch(/Test the whole automation first/);
    expect((await run(inner.id as Id<'step'>, (await run(null)).id)).steps[0]?.error).toMatch(/list of the repeating group was empty/);
    expect(await run(newId('step'))).toMatchObject({ status: 'failed', error: 'This step is not in the automation any more.' });
  });
  it('keeps long results of tests, and says so if those of another run are cut', async () => {
    const { run, inner, asTest } = world(['x'.repeat(20_000)]);
    const test = await run(null);
    expect(test.steps[0]?.output).toMatchObject({ cut: true });
    expect((await run(inner.id as Id<'step'>, test.id)).status).toBe('succeeded');
    asTest('published');
    const real = await run(null);
    expect((await run(inner.id as Id<'step'>, real.id)).steps[0]?.error).toMatch(/too long to be kept/);
  });
  it('runs a step without anything before it', async () => {
    const w = runWorld();
    const first = create(tables.projects, { [p.name]: say('Alone') });
    const run = await w.go([first, create(tables.projects, {})], {}, { test: { onlyStep: first.id as Id<'step'>, earlier: null } });
    expect(run).toMatchObject({ status: 'succeeded', steps: [{ stepId: first.id }] });
  });
});
