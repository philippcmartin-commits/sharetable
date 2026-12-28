import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AutomationDraft, AutomationView } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { OpenAutomation } from '../../src/automations/draft/OpenAutomation.ts';
import { sameContent } from '../../src/drafts/sameContent.ts';
import { draft, find, script, shown, viewOf } from './invented.ts';

/** Behaves like the server as far as this is concerned: one draft and a number that goes up. */
class FakeServer {
  now: AutomationView;
  saves: string[] = [];
  /** The next save fails with this. */ failure: Error | null = null;
  /** The next answer waits for this. */ gate: Promise<void> | null = null;
  constructor(view: AutomationView) { this.now = view; }
  read = (): Promise<AutomationView> => Promise.resolve(this.now);
  save = async (next: AutomationDraft, ifRevision: number): Promise<AutomationView> => {
    const { gate, failure } = this;
    this.gate = null; this.failure = null;
    if (gate) await gate;
    if (failure) throw failure;
    if (ifRevision !== this.now.revision) throw new ApiError('conflict', 'Somebody was faster', ['ifRevision']);
    this.saves.push(shown(next.steps));
    this.now = { ...this.now, draft: structuredClone(next), revision: this.now.revision + 1 };
    return this.now;
  };
  byOther(next: Partial<AutomationView>): void { this.now = { ...this.now, ...next, revision: this.now.revision + 1 }; }
}
const start = (): { server: FakeServer; open: OpenAutomation } => { const view = viewOf(draft(find('a'))); const server = new FakeServer(view); return { server,
  open: new OpenAutomation(view, server) }; };
const steps = (open: OpenAutomation): string => shown(open.draft.steps);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('saving the draft by itself', () => {
  it('saves a moment after the last change, once for several', async () => {
    const { server, open } = start();
    open.change(draft(find('a'), find('b')), 'adding a step');
    open.change(draft(find('a'), find('b'), find('c')), 'adding a step');
    expect(open.state.get().saving).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.saves).toEqual(['a b c']);
    expect(open.state.get()).toMatchObject({ saving: 'saved', view: { revision: 2 } });
  });
  it('saves what is changed while a request is on its way with the revision of its answer', async () => {
    const { server, open } = start();
    let letGo = (): void => {};
    server.gate = new Promise((resolve) => { letGo = resolve; });
    open.change(draft(find('b')), 'x');
    await vi.advanceTimersByTimeAsync(600);
    open.change(draft(find('c')), 'x');
    letGo();
    expect(await open.flush()).toBe(true);
    expect(server.saves).toEqual(['b', 'c']);
    expect(steps(open)).toBe('c');
  });
  it('keeps the change when the server is away, and tries again', async () => {
    const { server, open } = start();
    server.failure = new ApiError('offline', 'The server cannot be reached.');
    open.change(draft(find('b')), 'x');
    await vi.advanceTimersByTimeAsync(600);
    expect(open.state.get().saving).toBe('failed');
    expect(steps(open)).toBe('b');
    await vi.advanceTimersByTimeAsync(6000);
    expect(open.state.get().saving).toBe('saved');
    expect(server.saves).toEqual(['b']);
  });
  it('says when it closes that something was lost', async () => {
    const server = new FakeServer(viewOf(draft(find('a'))));
    let lost = 0;
    const open = new OpenAutomation(viewOf(draft(find('a'))), server, { onLost: () => { lost += 1; } });
    open.change(draft(find('b')), 'x');
    server.failure = new ApiError('offline', 'The server cannot be reached.');
    await open.close();
    expect(lost).toBe(1);
  });
  it('still saves an "Undo" that is clicked after it was closed', async () => {
    const { server, open } = start();
    open.change(draft(find('b')), 'x');
    await open.close();
    open.undo();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.saves).toEqual(['b', 'a']);
  });
});
describe('a script that this person may not write', () => {
  /** Takes only drafts whose scripts it has already, like the real one. */
  class Strict extends FakeServer {
    override save = async (next: AutomationDraft, ifRevision: number): Promise<AutomationView> => {
      const has = this.now.draft.steps.flatMap((one) => (one.type === 'runScript' ? [`${one.id} ${one.code ?? ''}`] : []));
      const refused = next.steps.find((one) => one.type === 'runScript' && !has.includes(`${one.id} ${one.code ?? ''}`));
      if (refused) throw new ApiError('notAllowed', 'Not without the right', ['draft', refused.id]);
      this.saves.push(shown(next.steps));
      return Promise.resolve(this.now = { ...this.now, draft: structuredClone(next), revision: this.now.revision + 1 });
    };
  }
  const begin = (mayWrite: boolean): { server: Strict; open: OpenAutomation; told: () => number } => {
    const view = viewOf(draft(find('a'), script('s')));
    const server = new Strict(view);
    let told = 0;
    return { server, told: () => told, open: new OpenAutomation(view, server, { closed: mayWrite ? [] : ['runScript'], onLeftOut: () => { told += 1; } }) };
  };
  it('is left out when undo brings it back, and everything else is saved', async () => {
    const { server, open, told } = begin(false);
    open.change(draft(find('a')), 'deleting a step');
    await open.flush();
    open.change(draft(find('a'), find('b')), 'adding a step');
    await open.flush();
    open.undo(); open.undo();
    open.change((now) => ({ ...now, steps: [...now.steps, find('c')] }), 'adding a step');
    expect(steps(open)).toBe('a s c');
    expect(await open.flush()).toBe(true);
    expect(steps(open)).toBe('a c');
    expect(server.saves).toEqual(['a', 'a b', 'a c']);
    expect([told(), open.state.get().saving]).toEqual([1, 'saved']);
  });
  it('leaves the steps of undo and redo as they are', async () => {
    const { open } = begin(false);
    open.change(draft(find('a')), 'deleting a step');
    await open.flush();
    open.undo();
    expect(await open.flush()).toBe(true);
    expect(steps(open)).toBe('a');
    expect(open.redo()).toBe('deleting a step');
  });
  it('is also left out when the automation closes in that moment', async () => {
    const { server, open } = begin(false);
    open.change(draft(find('a')), 'x');
    await open.flush();
    open.undo();
    open.change((now) => ({ ...now, steps: [...now.steps, find('b')] }), 'x');
    await open.close();
    expect(server.saves.at(-1)).toBe('a b');
  });
  it('is not taken from somebody who could have written it just now, until they say so', async () => {
    const { server, open } = begin(true);
    open.change(draft(find('a'), script('s', { code: 'mine' }), find('b')), 'x');
    expect(await open.flush()).toBe(false);
    expect(open.state.get()).toMatchObject({ saving: 'failed', error: { code: 'notAllowed' } });
    expect(open.draft.steps[1]).toMatchObject({ code: 'mine' });
    expect(await open.leaveOut()).toBe(true);
    expect(server.now.draft.steps[1]).toMatchObject({ code: 'return 1;' });
    expect(server.saves).toEqual(['a s b']);
  });
  it('gives up when the server refuses the rest too', async () => {
    const { server, open, told } = begin(false);
    server.save = () => { server.saves.push('asked'); return Promise.reject(new ApiError('notAllowed', 'No', ['draft', 's'])); };
    open.change(draft(find('a')), 'x');
    expect(await open.flush()).toBe(false);
    expect([server.saves.length, told(), open.state.get().saving]).toEqual([2, 0, 'failed']);
  });
});
describe('two people in one draft', () => {
  it('asks, saves nothing meanwhile, and "theirs" can be undone', async () => {
    const { server, open } = start();
    server.byOther({ draft: draft(find('theirs')) });
    open.change(draft(find('mine')), 'x');
    expect(await open.flush()).toBe(false);
    expect(open.state.get().conflict).not.toBeNull();
    open.change(draft(find('mine'), find('more')), 'x');
    await vi.advanceTimersByTimeAsync(5000);
    expect(server.saves).toEqual([]);
    open.takeTheirs();
    expect(steps(open)).toBe('theirs');
    expect(await open.flush()).toBe(true);
    expect(server.saves).toEqual([]);
    open.undo();
    expect(await open.flush()).toBe(true);
    expect(server.saves).toEqual(['mine more']);
  });
  it('writes the own one over theirs only after that was chosen', async () => {
    const { server, open } = start();
    server.byOther({ draft: draft(find('theirs')) });
    open.change(draft(find('mine')), 'x');
    await open.flush();
    open.keepMine();
    expect(await open.flush()).toBe(true);
    expect(server.saves).toEqual(['mine']);
    expect(open.state.get().conflict).toBeNull();
  });
  it('does not ask when only the name or the order was changed', async () => {
    const { server, open } = start();
    server.byOther({ name: 'Another name' });
    open.change(draft(find('mine')), 'x');
    expect(await open.flush()).toBe(true);
    expect(server.saves).toEqual(['mine']);
    expect(open.state.get().view.name).toBe('Another name');
  });
  it('does not go back to an answer that is older than what was saved since', () => {
    const open = new OpenAutomation(viewOf(draft(find('new')), 5), new FakeServer(viewOf(draft(find('new')), 5)));
    open.update(viewOf(draft(find('old')), 4));
    expect(steps(open)).toBe('new');
  });
  it('shows what others saved at once while nothing is changed here, and undo does not take it back', () => {
    const { open } = start();
    open.change(draft(find('b')), 'x');
    open.update(viewOf(draft(find('theirs')), 7));
    expect(steps(open)).toBe('b');
    const quiet = start().open;
    quiet.update(viewOf(draft(find('theirs')), 7));
    expect(steps(quiet)).toBe('theirs');
    expect(quiet.undo()).toBeNull();
  });
});
describe('after it is closed', () => {
  it('the own version can still be saved, over that of somebody else', async () => {
    const view = viewOf(draft(find('a')));
    const server = new FakeServer(view);
    const lost = vi.fn();
    const open = new OpenAutomation(view, server, { onLost: lost });
    server.byOther({ draft: draft(find('theirs')) });
    open.change(draft(find('mine')), 'change');
    await open.close();
    expect([lost.mock.calls.length, server.saves]).toEqual([1, []]);
    expect(await open.insist()).toBe(true);
    expect(server.saves).toEqual(['mine']);
  });
});
describe('sameContent', () => {
  it('ignores order of settings and undefined, but not the order of steps', () => {
    expect(sameContent({ a: 1, b: [1, { c: undefined }] }, { b: [1, {}], a: 1 })).toBe(true);
    expect(sameContent([1, 2], [2, 1])).toBe(false);
    expect(sameContent({ a: null }, {})).toBe(false);
    expect(sameContent([], {})).toBe(false);
  });
});
