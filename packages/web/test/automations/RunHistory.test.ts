import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Id, RunList, RunSummary } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { countNew, withFirst } from '../../src/automations/history/newest.ts';
import type { RunFilter } from '../../src/automations/history/newest.ts';
import { RunHistory } from '../../src/automations/history/RunHistory.ts';

const PAGE = 3;
const one = (number: number, status: RunSummary['status'] = 'succeeded'): RunSummary =>
  ({ id: `run${number}`, automationId: 'wflA', status, queuedAt: new Date(number * 1000).toISOString() }) as unknown as RunSummary;
/** A server with a few runs, three to a page. */
function fake(...first: RunSummary[]) {
  const all = new Map(first.map((run) => [run.id, run]));
  let broken: Error | null = null;
  const asked = { list: 0, read: [] as string[] };
  const server = {
    list: (filter: RunFilter, before: Id<'run'> | null): Promise<RunList> => {
      asked.list += 1;
      if (broken) return Promise.reject(broken);
      const fits = [...all.values()].filter(({ status }) => filter === 'all' || (filter === 'failed' ? status === 'failed' : status === 'running' || status === 'queued'))
        .toSorted((a, b) => b.queuedAt.localeCompare(a.queuedAt));
      const from = before ? fits.findIndex(({ id }) => id === before) + 1 : 0;
      const runs = fits.slice(from, from + PAGE);
      return Promise.resolve({ runs, next: fits.length > from + PAGE ? runs.at(-1)?.id ?? null : null });
    },
    read: (id: Id<'run'>): Promise<RunSummary> => { asked.read.push(id); const run = all.get(id); return run ? Promise.resolve(run) : Promise.reject(new ApiError('notFound', 'Gone')); },
  };
  const history = new RunHistory(server, null);
  return { history, asked, put: (...runs: RunSummary[]) => { for (const run of runs) all.set(run.id, run); }, drop: (id: string) => { all.delete(id as Id<'run'>); }, fail: (error: Error | null) => { broken = error; } };
}
const settle = () => vi.advanceTimersByTimeAsync(600);
const rows = (history: RunHistory): string[] => history.state.get().shown.runs.map(({ id, status }) => `${id} ${status}`);
const ids = (history: RunHistory): string[] => history.state.get().shown.runs.map(({ id }) => id);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('the open list of runs', () => {
  it('takes in what is new, and keeps what was fetched below', async () => {
    const { history, put } = fake(one(1), one(2), one(3), one(4), one(5));
    history.open();
    await settle();
    await history.more();
    expect(ids(history)).toEqual(['run5', 'run4', 'run3', 'run2', 'run1']);
    put(one(6, 'running'));
    history.hear({ type: 'again' });
    await settle();
    expect(ids(history)).toEqual(['run6', 'run5', 'run4', 'run3', 'run2', 'run1']);
    expect(history.state.get().shown.next).toBeNull();
  });
  it('moves no row while it is held, but changes the words of those that are there', async () => {
    const { history, put } = fake(one(1), one(2, 'running'));
    history.open();
    await settle();
    history.hold(true);
    put(one(2, 'failed'), one(3));
    history.hear({ type: 'again' });
    await settle();
    expect(rows(history)).toEqual(['run2 failed', 'run1 succeeded']);
    const { shown, newest } = history.state.get();
    expect(countNew(shown, newest)).toBe(1);
    history.release();
    expect(ids(history)).toEqual(['run3', 'run2', 'run1']);
    put(one(4));
    history.hear({ type: 'again' });
    await settle();
    expect(ids(history)).not.toContain('run4');
    history.hold(false);
    expect(ids(history)).toContain('run4');
  });
  it('asks for runs that were going on and aren\'t on the first page any more', async () => {
    const { history, asked, put, drop } = fake(one(1, 'running'), one(2, 'running'), one(3), one(4), one(5));
    history.open();
    await settle();
    await history.more();
    put(one(1, 'failed'), one(6));
    drop('run2');
    history.hear({ type: 'again' });
    await settle();
    expect(asked.read.toSorted()).toEqual(['run1', 'run2']);
    expect(rows(history)).toEqual(['run6 succeeded', 'run5 succeeded', 'run4 succeeded', 'run3 succeeded', 'run1 failed']);
  });
  it('drops from "running" what is over', async () => {
    const { history, put } = fake(one(1, 'running'), one(2, 'queued'));
    history.open('running');
    await settle();
    put(one(1));
    history.hear({ type: 'again' });
    await settle();
    expect(ids(history)).toEqual(['run2']);
  });
  it('asks once for many messages, and not for those of other automations', async () => {
    const { asked } = fake();
    const list = vi.fn(() => Promise.resolve({ runs: [], next: null }));
    const history = new RunHistory({ list, read: () => Promise.reject(new Error('not asked')) }, 'wflA' as Id<'automation'>);
    history.open();
    await settle();
    const news = (automationId: string, runId = 'run1') => ({ type: 'runChanged', baseId: 'app1', runs: [{ automationId, runId }] }) as unknown as Parameters<RunHistory['hear']>[0];
    history.hear(news('wflB'));
    await settle();
    expect(list).toHaveBeenCalledTimes(1);
    for (let count = 0; count < 20; count += 1) history.hear(news('wflA'));
    await settle();
    expect(list).toHaveBeenCalledTimes(2);
    expect(asked.list).toBe(0);
  });
  it('stays as it is while the server is away, and says so if it never came', async () => {
    const { history, fail } = fake(one(1));
    history.open();
    await settle();
    fail(new ApiError('offline', 'No answer'));
    history.hear({ type: 'again' });
    await settle();
    expect(history.state.get()).toMatchObject({ stage: 'ready' });
    history.open('failed');
    await settle();
    expect(history.state.get()).toMatchObject({ stage: 'failed', filter: 'failed' });
  });
  it('forgets answers for a filter that isn\'t chosen any more', async () => {
    const late = Promise.withResolvers<RunList>();
    const history = new RunHistory({ list: (filter) => (filter === 'all' ? late.promise : Promise.resolve({ runs: [one(1, 'failed')], next: null })), read: () => Promise.reject(new Error('not asked')) }, null);
    history.open('all');
    history.open('failed');
    await settle();
    late.resolve({ runs: [one(9)], next: null });
    await settle();
    expect(ids(history)).toEqual(['run1']);
  });
});
describe('a first page that shares nothing with what is known', () => {
  it('replaces it, so that no gap stays unseen', () => {
    const known: RunList = { runs: [one(3), one(2), one(1)], next: null };
    const first: RunList = { runs: [one(20), one(19), one(18)], next: 'run18' as Id<'run'> };
    expect(withFirst(known, first)).toEqual(first);
  });
});
