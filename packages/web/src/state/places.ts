import type { BaseDescription, Id, WorkspaceSummary } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isPassing } from '../api/patiently.ts';
import { forgetHomes, settle } from './homes.ts';
import { live } from './live.ts';
import { loadSession } from './session.ts';
import { createStore, useStore } from './store.ts';

/** `data` stays while something newer is fetched. `error`: the last try failed. */
interface Kept<T> { data: T | null; error: unknown }
const NOTHING = { data: null, error: null };

const workspaces = createStore<Kept<WorkspaceSummary[]>>(NOTHING);
export const useWorkspaces = (): Kept<WorkspaceSummary[]> => useStore(workspaces);
export async function loadWorkspaces(): Promise<void> {
  try { const answer = await call('listWorkspaces'); workspaces.set({ data: answer.workspaces, error: null }); } catch (error) { workspaces.set(({ data }) => ({ data, error })); }
}

interface OpenBase extends Kept<BaseDescription> { id: Id<'base'> | null }
const base = createStore<OpenBase>({ id: null, ...NOTHING });
export const useBase = (): OpenBase => useStore(base);
export const currentBase = (): BaseDescription | null => base.get().data;
const AGAIN_MS = 5000;
let turn = 0;
let again: ReturnType<typeof setTimeout> | undefined;
let newest: Promise<void> = Promise.resolve();
/**
 * Fetches the open base again. Of several at once only the answer to the last one counts, and all of them wait for it: afterwards everything
 * is known that was there before. While the server can't be reached, what is there stays, and it is tried again.
 */
export const loadBase = (): Promise<void> => (newest = fetchBase());
async function fetchBase(): Promise<void> {
  const { id } = base.get();
  if (!id) return;
  const mine = ++turn;
  clearTimeout(again);
  const answer = await call('readBase', { params: { baseId: id } }).then((data) => ({ data, error: null }), (error: unknown) => ({ data: null, error }));
  // Also when this one failed: the newest may still bring it.
  if (mine !== turn) { if (base.get().id === id) await newest; return; }
  if (answer.data) settle(answer.data);
  base.set(({ data }) => ({ id, data: answer.data ?? (isPassing(answer.error) ? data : null), error: answer.error }));
  if (answer.error !== null && base.get().data) again = setTimeout(() => { void loadBase(); }, AGAIN_MS);
}
/** `onlyInterfaces`: what changes there is followed, but the base itself isn't asked for. It would be closed for somebody who only has an interface. */
export function openBase(id: Id<'base'> | null, { onlyInterfaces = false }: { onlyInterfaces?: boolean } = {}): void {
  live.open(id);
  const shown = onlyInterfaces ? null : id;
  if (shown === base.get().id) return;
  turn += 1;
  clearTimeout(again);
  base.set({ id: shown, ...NOTHING });
  void loadBase();
}
/** At the end of a session, so the next person at this computer never sees what the last one had open. */
export function forgetPlaces(): void { openBase(null); forgetHomes(); live.close(); workspaces.set(NOTHING); }

live.listen((news) => {
  if (news.type === 'structure') void loadBase();
  if (news.type === 'access' || news.type === 'again') { void loadSession(); void loadWorkspaces(); void loadBase(); }
});
