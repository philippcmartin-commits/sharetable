import { useEffect, useRef } from 'react';
import { isPassing } from '../api/patiently.ts';
import { useLoad } from '../parts/useLoad.ts';
import { live } from '../state/live.ts';

/** `isOld`: the newest state couldn't be fetched, and what is shown is from before. */
interface Shown<T> { data: T | null; isOld: boolean; error: unknown; reload: () => void }
/** Who has access. Whatever somebody else gives or takes shows at once. While that can't be fetched, what was there stays, with a word about it. */
export function useAccess<T>(key: string, load: () => Promise<T>): Shown<T> {
  const loaded = useLoad<T>(key, load);
  const { reload } = loaded;
  useEffect(() => live.listen((news) => { if (news.type === 'access' || news.type === 'again') reload(); }), [reload]);
  const last = useRef<{ key: string; data: T } | null>(null);
  if (loaded.data) last.current = { key, data: loaded.data };
  const isOld = loaded.state === 'failed' && isPassing(loaded.error) && last.current?.key === key;
  return { data: isOld ? last.current?.data ?? null : loaded.data, isOld, error: loaded.state === 'failed' && !isOld ? loaded.error : null, reload };
}
