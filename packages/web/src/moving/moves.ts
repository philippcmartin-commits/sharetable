import { t } from '@sharetable/shared';
import type { Id, MoveState } from '@sharetable/shared';
import { addressOf, call } from '../api/call.ts';
import { download } from '../parts/saveFile.ts';
import { say } from '../parts/Toasts.tsx';
import { basePlace, goTo } from '../state/place.ts';
import { signedInAs } from '../state/session.ts';
import { createStore, useStore } from '../state/store.ts';
import { endText, isOver } from './moveTexts.ts';
import { remember, remembered } from './remembered.ts';
import type { Remembered } from './remembered.ts';

type MoveId = Id<'move'>;
/** Snapshots, restores and imports of this person that run, and those that ended and were not put away yet. Newest first. */
const moves = createStore<readonly MoveState[]>([]);
export const useMoves = (): readonly MoveState[] => useStore(moves);
/** Those that were told to stop, and haven't yet. */
const stopping = createStore<ReadonlySet<MoveId>>(new Set());
export const useStopping = (): ReadonlySet<MoveId> => useStore(stopping);

/** How often each one is on the screen. Whoever sees it needs no message about it. */
const shown = new Map<MoveId, number>();
let isFollowing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
/** When somebody last began to wait. */
let since = 0;
let turn = 0;

/** Quick at first, because most are over soon, and then ever more rarely. */
function pauseAfter(waitedMs: number): number {
  if (waitedMs < 10_000) return 700;
  if (waitedMs < 60_000) return 2000;
  return waitedMs < 600_000 ? 5000 : 15_000;
}
/** Whoever looks at a base as somebody else is told of no work, not even of their own. */
const me = (): string | null => { const info = signedInAs(); return info && !info.viewingAs ? info.user.id : null; };

/** For as long as somebody is signed in: goes on with what was under way before the page was loaded, and tells how it ended. */
export function followMoves(): () => void {
  const seen = (): void => { if (!document.hidden) { since = Date.now(); void look(); } };
  isFollowing = true;
  seen();
  document.addEventListener('visibilitychange', seen);
  return () => {
    isFollowing = false;
    turn += 1;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', seen);
    moves.set([]);
    stopping.set(new Set());
  };
}
/** With the answer of the route that started it. From here on it is followed, wherever the person goes. */
export function follow(move: MoveState): void { adopt([move]); }
/** Also finds what the same person started elsewhere. */
export async function findMoves(workspaceId: Id<'workspace'>): Promise<void> {
  if (!me()) return;
  const { moves: found } = await call('listMoves', { params: { workspaceId } });
  const known = new Set(moves.get().map(({ id }) => id));
  adopt(found.filter((move) => !isOver(move) && !known.has(move.id)));
}
function adopt(found: readonly MoveState[]): void {
  const userId = me();
  if (!userId || !isFollowing || found.length === 0) return;
  const ids = new Set(found.map(({ id }) => id));
  remember(userId, (before) => [...found.map(({ id, workspaceId }) => ({ id, workspaceId, told: false })), ...before.filter(({ id }) => !ids.has(id))]);
  moves.set((all) => [...found, ...all.filter(({ id }) => !ids.has(id))]);
  since = Date.now();
  plan();
}
export async function stopMove(id: MoveId): Promise<void> {
  stopping.set((all) => new Set([...all, id]));
  try { put([await call('stopMove', { params: { moveId: id } })]); } catch (error) { settle([id]); throw error; }
  since = Date.now();
  plan();
}
/** The person has seen how it ended. */
export function putAway(id: MoveId): void {
  const userId = me();
  if (userId) remember(userId, (before) => before.filter((one) => one.id !== id));
  moves.set((all) => all.filter((one) => one.id !== id));
}
/** Gone the next time, because nobody needs it any more. What failed has something to say, and a ZIP file waits to be fetched. */
const isDone = ({ kind, status }: MoveState): boolean => status === 'stopped' || (status === 'ready' && kind !== 'export');
export const packedFile = (id: MoveId): string => addressOf('readPackedBase', { moveId: id });
/** While it is on the screen. */
export function show(id: MoveId): () => void {
  shown.set(id, (shown.get(id) ?? 0) + 1);
  return () => {
    const left = (shown.get(id) ?? 1) - 1;
    if (left > 0) { shown.set(id, left); return; }
    shown.delete(id);
    const move = moves.get().find((one) => one.id === id);
    if (move && isDone(move)) putAway(id);
  };
}

function plan(): void {
  clearTimeout(timer);
  if (isFollowing) timer = setTimeout(() => { void look(); }, pauseAfter(Date.now() - since));
}
/** One question for each workspace in which something is under way, or of which nobody knows yet how it ended. */
async function look(): Promise<void> {
  clearTimeout(timer);
  const userId = me();
  if (!userId || !isFollowing || document.hidden) return;
  const known = new Map(moves.get().map((move) => [move.id, move]));
  const open = remembered(userId).filter(({ id }) => { const move = known.get(id); return !move || !isOver(move); });
  if (open.length === 0) return;
  const mine = ++turn;
  const isAll = await Promise.all([...Map.groupBy(open, ({ workspaceId }) => workspaceId)].map(([workspaceId, asked]) => ask(userId, workspaceId, asked, () => mine === turn)));
  // One that failed is asked again, and so is what still runs.
  if (mine === turn && (isAll.includes(false) || moves.get().some((move) => !isOver(move)))) plan();
}
/** false: the server couldn't be asked. */
async function ask(userId: string, workspaceId: Id<'workspace'>, asked: readonly Remembered[], isNewest: () => boolean): Promise<boolean> {
  const answer = await call('listMoves', { params: { workspaceId } }).catch(() => null);
  if (!answer) return false;
  if (!isNewest()) return true;
  const found = asked.flatMap(({ id }) => answer.moves.filter((move) => move.id === id));
  // After a month nobody knows them any more.
  const gone = new Set(asked.map(({ id }) => id).filter((id) => !found.some((move) => move.id === id)));
  if (gone.size > 0) { remember(userId, (before) => before.filter(({ id }) => !gone.has(id))); moves.set((all) => all.filter(({ id }) => !gone.has(id))); }
  put(found);
  return true;
}
/** What is over stays over, also when an older answer comes late. */
function put(found: readonly MoveState[]): void {
  const before = new Map(moves.get().map((move) => [move.id, move]));
  for (const move of found) { const known = before.get(move.id); if (!known || !isOver(known) || isOver(move)) before.set(move.id, move); }
  moves.set([...before.values()].sort((one, other) => other.startedAt.localeCompare(one.startedAt)));
  const over = found.filter(isOver);
  for (const move of over) tellEnd(move);
  settle(over.map(({ id }) => id));
}
function settle(ids: readonly MoveId[]): void { if (ids.some((id) => stopping.get().has(id))) stopping.set((all) => new Set([...all].filter((id) => !ids.includes(id)))); }

/** Once in all tabs of this browser, and only if it isn't on the screen anyway. */
function tellEnd(move: MoveState): void {
  const userId = me();
  if (!userId || remembered(userId).find(({ id }) => id === move.id)?.told !== false) return;
  remember(userId, (before) => before.map((one) => (one.id === move.id ? { ...one, told: true } : one)));
  if (shown.has(move.id)) return;
  const { kind, status, baseId, tableId } = move;
  if (isDone(move)) putAway(move.id);
  if (status === 'stopped' && stopping.get().has(move.id)) return;
  const open = (label: string, part: 'tables' | 'snapshots' = 'tables') => ({ label, run: () => { if (baseId) goTo(basePlace(baseId, tableId ? { tableId } : { part })); } });
  const action = !baseId ? null : kind === 'snapshot' ? open(t('Show snapshots'), 'snapshots') : status !== 'ready' ? null
    : kind === 'export' ? { label: t('Download'), run: () => { download(packedFile(move.id)); } } : open(t('Open|verb'));
  say(endText(move), { bad: status === 'failed', topic: move.id, ...(action ? { action } : {}) });
}
