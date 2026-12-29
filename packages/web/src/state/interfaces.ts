import type { Id, InterfaceSummary, PageConfig } from '@toastable/shared';
import { call } from '../api/call.ts';
import { ApiError } from '../api/ApiError.ts';
import { live } from './live.ts';
import { createStore, useStore } from './store.ts';

type PageType = PageConfig['type'];
interface Interfaces { baseId: Id<'base'> | null; /** null: not known yet. Stays while something newer is fetched. */ data: InterfaceSummary[] | null; error: unknown }
const store = createStore<Interfaces>({ baseId: null, data: null, error: null });
/** The interfaces of the open base that this person can open, each with its pages. */
export const useInterfaces = (): Interfaces => useStore(store);
/** What kind of page this is, as far as this person has it. */
export const typeOfPage = (id: Id<'page'>): PageType | undefined => store.get().data?.flatMap(({ pages }) => pages).find((page) => page.id === id)?.type;
let turn = 0;

export async function loadInterfaces(): Promise<void> {
  const { baseId } = store.get();
  if (!baseId) return;
  const mine = ++turn;
  const answer = await call('listInterfaces', { params: { baseId } }).then(({ interfaces }) => ({ data: interfaces, error: null }), (error: unknown) => ({ data: null, error }));
  if (mine !== turn) return;
  // Whoever has lost all of them hears the same as somebody who never had one.
  const isGone = answer.error instanceof ApiError && answer.error.code === 'notFound';
  store.set(({ data }) => ({ baseId, data: isGone ? [] : answer.data ?? data, error: isGone ? null : answer.error }));
}
export function openInterfaces(baseId: Id<'base'> | null): void {
  if (baseId === store.get().baseId) return;
  turn += 1;
  store.set({ baseId, data: null, error: null });
  void loadInterfaces();
}
live.listen((news) => {
  if (news.type === 'access' || news.type === 'again' || (news.type === 'interfaces' && news.baseId === store.get().baseId)) void loadInterfaces();
});
