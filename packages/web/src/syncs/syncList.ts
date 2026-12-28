import { useCallback, useEffect, useRef } from 'react';
import type { Id, SyncView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { useLoad } from '../parts/useLoad.ts';
import { live } from '../state/live.ts';

const [BUSY_MS, REST_MS] = [1000, 10_000];
interface Syncs { syncs: readonly SyncView[] | null; error: unknown; reload: () => void }
/**
 * The syncs of a base, for somebody who manages access there. Asked again every second while records come in. `isLasting`: also now and then without that, because
 * nobody tells the base of the source when something changes in the base of the copy.
 */
export function useSyncs(baseId: Id<'base'>, { isLasting }: { isLasting: boolean }): Syncs {
  const { data, state, reload, ...rest } = useLoad(`syncs-${baseId}`, () => call('listSyncs', { params: { baseId } }).then(({ syncs }) => syncs));
  // One try that fails on the way doesn't empty the screen.
  const last = useRef<{ baseId: string; syncs: readonly SyncView[] } | null>(null);
  if (data) last.current = { baseId, syncs: data };
  useEffect(() => live.listen(({ type }) => { if (type === 'structure' || type === 'access' || type === 'again') reload(); }), [reload]);
  const syncs = last.current?.baseId === baseId ? last.current.syncs : null;
  const isBusy = syncs?.some(({ progress }) => progress !== null) === true;
  useEffect(() => {
    if (!isBusy && !isLasting) return undefined;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, isBusy ? BUSY_MS : REST_MS);
    return () => { clearInterval(timer); };
  }, [isBusy, isLasting, reload]);
  return { syncs, error: state === 'failed' ? (rest as { error: unknown }).error : null, reload: useCallback(() => { reload(); }, [reload]) };
}
