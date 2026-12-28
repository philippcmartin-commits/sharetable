import { call } from '../api/call.ts';
import { live } from './live.ts';
import { createStore } from './store.ts';

/** `unread`: the number at the bell. `news` counts up when an open list is old: something new arrived, or was read on another screen. */
export const inbox = createStore({ unread: 0, news: 0 });
let turn = 0;
export function setUnread(unread: number): void {
  turn += 1;
  inbox.set((before) => (unread === before.unread ? before : { unread, news: before.news + (unread > before.unread ? 1 : 0) }));
}
/** Requests of this screen that mark something as read. The list shows that already. */
let marking = 0;
export async function marked(asked: Promise<{ unread: number }>): Promise<void> {
  marking += 1;
  try { setUnread((await asked).unread); } finally { marking -= 1; }
}
function told({ unread, again }: { unread: number; again?: true }): void {
  const { unread: before, news } = inbox.get();
  setUnread(unread);
  if (inbox.get().news === news && (again || (unread < before && marking === 0))) inbox.set((now) => ({ ...now, news: now.news + 1 }));
}
async function count(): Promise<void> {
  const asked = ++turn;
  const { unread } = await call('countInbox');
  // A number that came over the live connection meanwhile is the newer one.
  if (asked === turn) setUnread(unread);
}
/** Keeps the number right while somebody is signed in, on every page. The server sends it when it changes, and it is asked for whenever the connection begins. */
export function followInbox(): () => void {
  const leave = live.listen((news) => {
    if (news.type === 'inbox') told(news);
    // Without an answer the old number stays until the next one.
    if (news.type === 'ready') count().catch(() => {});
  });
  live.stay();
  return () => { leave(); turn += 1; inbox.set({ unread: 0, news: 0 }); };
}
