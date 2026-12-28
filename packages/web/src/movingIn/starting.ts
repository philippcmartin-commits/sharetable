import { list } from '@sharetable/shared';
import type { Id, MoveState } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';
import { call } from '../api/call.ts';

/** What was sent. `source`: the program and the base there, or the files. `name`: of the new base. */
interface Sent { source: string; name: string }
/** Runs a start, and gives the move that came of it. */
export type Starter = (what: Sent, start: () => Promise<MoveState>) => Promise<MoveState>;
type List = () => Promise<readonly MoveState[]>;
type Known = ReadonlySet<Id<'move'>>;
/**
 * A start makes a whole base, so it must not happen twice only because an answer got lost. Then nobody knows whether the server began. The next try with the same
 * base and name looks for a move that wasn't there before, and only starts if there is none. Whoever starts something else gets that.
 * The server doesn't say what a move reads, only what the new base is called. So an import with the same name from another tab, in the same moments, would be taken for it.
 */
export function onlyOnce(list: List): Starter {
  /** What nobody got an answer for, with the moves that were there before. */
  const unsure = new Map<string, Known>();
  /** Those that somebody has seen already. */
  const shown = new Set<Id<'move'>>();
  const show = (move: MoveState): MoveState => { shown.add(move.id); return move; };
  return async ({ source, name }, start) => {
    const key = JSON.stringify([source, name]);
    const known = unsure.get(key);
    const now = await list();
    const found = known && now.find((move) => move.kind === 'import' && move.name === name && !known.has(move.id) && !shown.has(move.id));
    unsure.delete(key);
    if (found) return show(found);
    try { return show(await start()); } catch (error) {
      if (error instanceof ApiError && (error.code === 'offline' || error.code === 'serverError')) unsure.set(key, new Set(now.map(({ id }) => id)));
      throw error;
    }
  };
}
export const starterFor = (workspaceId: Id<'workspace'>): Starter => onlyOnce(async () => (await call('listMoves', { params: { workspaceId } })).moves);
