import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const [listeners, answers] = [new Set<(news: { type: string; unread?: number; again?: true }) => void>(), [] as ((unread: number) => void)[]];
vi.mock('../../src/state/live.ts', () => ({ live: { stay: vi.fn(), listen: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; } } }));
vi.mock('../../src/api/call.ts', () => ({ call: () => new Promise((resolve) => { answers.push((unread) => { resolve({ unread }); }); }) }));
const { followInbox, inbox, marked, setUnread } = await import('../../src/state/inbox.ts');
const hear = (news: { type: string; unread?: number; again?: true }): void => { for (const listener of listeners) listener(news); };
let leave: () => void;
beforeEach(() => { answers.length = 0; leave = followInbox(); });
afterEach(() => { leave(); });

it('asks for the number whenever the connection begins', async () => {
  hear({ type: 'ready' });
  answers[0]?.(3);
  await vi.waitFor(() => { expect(inbox.get()).toEqual({ unread: 3, news: 1 }); });
});
it('takes the number that came over the connection, not an answer that was on its way', async () => {
  hear({ type: 'ready' });
  hear({ type: 'inbox', unread: 5 });
  answers[0]?.(4);
  await Promise.resolve(); await Promise.resolve();
  expect(inbox.get().unread).toBe(5);
});
it('counts something new only when the number rises', () => {
  setUnread(2); setUnread(1); setUnread(1);
  expect(inbox.get()).toEqual({ unread: 1, news: 1 });
});
it('forgets everything when the person leaves', () => {
  setUnread(2); leave();
  expect(inbox.get()).toEqual({ unread: 0, news: 0 });
  expect(listeners.size).toBe(0);
});
it('knows that an open list is old when an automation failed again, or another screen has read something', () => {
  setUnread(2);
  hear({ type: 'inbox', unread: 2, again: true });
  expect(inbox.get()).toEqual({ unread: 2, news: 2 });
  hear({ type: 'inbox', unread: 1 });
  expect(inbox.get()).toEqual({ unread: 1, news: 3 });
});
it('leaves the list alone when this screen has read something, whichever answer comes first', async () => {
  setUnread(3);
  const { promise, resolve } = Promise.withResolvers<{ unread: number }>();
  const done = marked(promise);
  hear({ type: 'inbox', unread: 2 });
  resolve({ unread: 2 });
  await done;
  hear({ type: 'inbox', unread: 2 });
  expect(inbox.get()).toEqual({ unread: 2, news: 1 });
});
