import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableDescription, ViewConfig, ViewDescription } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { ViewDraft } from '../../src/table/ViewDraft.ts';

const saved: { name: string; config: unknown }[] = [];
let problem: ApiError | null = null;
vi.mock('../../src/api/call.ts', () => ({ call: vi.fn((_: string, { body }: { body: { name: string; config: unknown } }) => { if (problem) return Promise.reject(problem); saved.push(body); return Promise.resolve({}); }) }));
vi.mock('../../src/state/places.ts', () => ({ loadBase: () => Promise.resolve() }));

const config = { type: 'grid', fields: [], sort: [], group: [], rowHeight: 'short' } as unknown as ViewConfig;
const tall = { ...config, rowHeight: 'tall' };
const table = { id: 'tblA', fields: [], permissions: ['view.manage'], views: [] } as unknown as TableDescription;
const view = (locked = false) => ({ id: 'viwA', name: 'A', personal: false, locked, state: 'complete', config }) as unknown as ViewDescription;
const listeners = new Set<(event: unknown) => void>();
beforeEach(() => {
  vi.useFakeTimers(); saved.length = 0; problem = null; listeners.clear();
  vi.stubGlobal('addEventListener', (_: string, listener: () => void) => { listeners.add(listener); });
  vi.stubGlobal('removeEventListener', (_: string, listener: () => void) => { listeners.delete(listener); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const change = (draft: ViewDraft) => { draft.change({ rowHeight: 'tall' } as never); };

describe('the settings of a view', () => {
  it('are saved a moment after a change', async () => {
    const draft = new ViewDraft('appA', table, view(), config);
    change(draft);
    await vi.advanceTimersByTimeAsync(1000);
    expect([saved, draft.state.get()]).toMatchObject([[{ config: tall }], { isChanged: false, isOwn: false }]);
    expect(listeners.size).toBe(0);
    // Nothing else is sent, so that the name somebody else has just given the view stays.
    expect(saved).toEqual([{ config: tall }]);
  });
  it('of two people at the same time are both kept', async () => {
    const draft = new ViewDraft('appA', table, view(), config);
    change(draft);
    // Somebody else has saved something else meanwhile, and another height, over which the last one wins.
    const theirs = { ...config, mayReveal: true, rowHeight: 'medium' } as unknown as ViewConfig;
    draft.update(table, view(), theirs);
    const both = { ...theirs, rowHeight: 'tall' };
    expect(draft.state.get()).toMatchObject({ config: both, isChanged: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect([saved, draft.state.get()]).toMatchObject([[{ config: both }], { config: both, isChanged: false }]);
    // What was saved isn't one's own any more.
    draft.change({ sort: [] } as never);
    draft.update(table, view(), config);
    expect(draft.state.get().config).toEqual({ ...config, sort: [] });
    draft.reset();
  });
  it('stay private when they were changed in a locked view that is unlocked later, until the person saves them for everyone', async () => {
    const draft = new ViewDraft('appA', table, view(true), config);
    change(draft);
    draft.update(table, view(false), config);
    draft.change({ sort: [] } as never);
    await vi.advanceTimersByTimeAsync(1000);
    expect([saved, draft.state.get()]).toMatchObject([[], { isChanged: true, isOwn: true, config: tall }]);
    draft.close();
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual([]);
    draft.save();
    await vi.advanceTimersByTimeAsync(0);
    expect([saved, draft.state.get().isOwn]).toMatchObject([[{ config: tall }], false]);
  });
  it('become private when the view is locked before they were saved', async () => {
    const draft = new ViewDraft('appA', table, view(), config);
    change(draft);
    draft.update(table, view(true), config);
    await vi.advanceTimersByTimeAsync(1000);
    expect([saved, draft.state.get(), listeners.size]).toMatchObject([[], { isOwn: true, config: tall }, 0]);
    draft.reset();
    expect(draft.state.get()).toMatchObject({ isOwn: false, isChanged: false, config });
  });
  it('are not lost when the page is closed right after a change: the browser asks, and they are sent at once', async () => {
    const draft = new ViewDraft('appA', table, view(), config);
    change(draft);
    const event = { preventDefault: vi.fn() };
    for (const listener of [...listeners]) listener(event);
    await vi.advanceTimersByTimeAsync(0);
    expect([event.preventDefault.mock.calls.length, saved.length, listeners.size]).toEqual([1, 1, 0]);
  });
  it('are kept with the reason when they can not be saved', async () => {
    problem = new ApiError('serverError', 'Broken');
    const draft = new ViewDraft('appA', table, view(), config);
    change(draft);
    await vi.advanceTimersByTimeAsync(1000);
    expect([draft.state.get(), listeners.size]).toMatchObject([{ isChanged: true, isOwn: false, config: tall, error: problem }, 1]);
    draft.close();
    await vi.advanceTimersByTimeAsync(0);
    expect(listeners.size).toBe(0);
  });
});
