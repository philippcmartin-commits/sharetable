import type { Id, SyncReason } from '@sharetable/shared';
import type { RecordStore } from '../data/records/store.ts';
import type { Holder } from '../data/syncs/rights.ts';
import { workingBeside } from '../data/syncs/rows.ts';
import type { Sync } from '../data/syncs/rows.ts';
import { whyNot } from '../data/syncs/work.ts';

export interface Judging {
  store: RecordStore;
  /** The rights of this person at this moment. */ holderOf(userId: Id<'user'>): Holder;
  /** It can't go on by itself. */ pause(sync: Sync, reason: SyncReason): void;
}
/**
 * Work for one sync can reach those beside it: types follow the source, two links become one. So before it, each of them is asked what its own round would ask,
 * and rests if anything is missing. A right can have been taken away a moment ago. true: at least one rests from now on.
 */
export function restUnfit({ store, holderOf, pause }: Judging, sync: Pick<Sync, 'source' | 'copy' | 'keeperId'>): boolean {
  const unfit = workingBeside(store.db, sync).flatMap((one) => { const reason = whyNot(store, holderOf, one); return reason === null || reason === 'wait' ? [] : [{ one, reason }]; });
  if (unfit.length === 0) return false;
  for (const { one, reason } of unfit) pause(one, reason);
  // Without them, a link of another one can have become names, for which its keeper has to see more.
  restUnfit({ store, holderOf, pause }, sync);
  return true;
}
