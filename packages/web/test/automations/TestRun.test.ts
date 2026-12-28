import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id, RunView } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { TestRun } from '../../src/automations/testing/TestRun.ts';
import { step } from './invented.ts';

const view = (id: string, status: RunView['status']): RunView => ({ id, status, steps: [], error: null }) as unknown as RunView;
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
function fake(...answers: (RunView['status'] | Error)[]) {
  const asked: unknown[] = [];
  let started = 0;
  const server = {
    start: (ask: unknown) => { asked.push(ask); return Promise.resolve(`run${++started}` as Id<'run'>); }, stop: () => Promise.resolve(),
    read: (id: Id<'run'>) => { const next = answers.shift() ?? 'succeeded'; return next instanceof Error ? Promise.reject(next) : Promise.resolve(view(id, next)); },
  };
  return { asked, test: new TestRun(server) };
}
describe('a test', () => {
  it('is followed to its end, also when the server is away for a moment', async () => {
    const { test } = fake('queued', new ApiError('offline', 'No answer'), 'running', 'failed');
    await test.start(null, null);
    expect(test.state.get().stage).toBe('running');
    await vi.runAllTimersAsync();
    expect(test.state.get()).toMatchObject({ stage: 'over', error: null, run: { status: 'failed' } });
  });
  it('of one step takes the values of the last whole test, not of another single one', async () => {
    const { asked, test } = fake();
    await test.start(step('stpA'), null);
    await test.start(null, 'rec1' as Id<'record'>);
    await test.start(step('stpA'), null);
    await test.start(step('stpB'), null);
    expect(asked).toEqual([{ recordId: null, stepId: 'stpA', earlier: null }, { recordId: 'rec1', stepId: null, earlier: null },
      { recordId: null, stepId: 'stpA', earlier: 'run2' }, { recordId: null, stepId: 'stpB', earlier: 'run2' }]);
  });
  it('that was replaced by a newer one says nothing any more, even if its answer comes later', async () => {
    const late = Promise.withResolvers<RunView>();
    let started = 0;
    const test = new TestRun({ start: () => Promise.resolve(`run${++started}` as Id<'run'>), stop: () => Promise.resolve(), read: (id) => (id === 'run1' ? late.promise : Promise.resolve(view(id, 'succeeded'))) });
    const first = test.start(null, null);
    await vi.advanceTimersByTimeAsync(0);
    await test.start(null, null);
    late.resolve(view('run1', 'failed'));
    await first;
    expect(test.state.get().run).toMatchObject({ id: 'run2', status: 'succeeded' });
  });
  it('that can\'t be read any more is over, with the reason', async () => {
    const { test } = fake(new ApiError('notFound', 'Gone'));
    await test.start(null, null);
    expect(test.state.get()).toMatchObject({ stage: 'over', error: { message: 'Gone' } });
  });
});
