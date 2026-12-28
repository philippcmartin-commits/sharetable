import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/ApiError.ts';
import { renewed } from '../state/session.ts';
import { useStore } from '../state/store.ts';

type Loaded<T> = { state: 'loading'; data: null } | { state: 'ready'; data: T } | { state: 'failed'; error: unknown; data: null };
/** Fetches when the key changes, and again with `reload`. What is on the screen stays there while it is fetched again. An answer for an earlier key is dropped. */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> & { reload: () => void } {
  const [kept, setKept] = useState<{ key: string; loaded: Loaded<T> }>({ key, loaded: { state: 'loading', data: null } });
  const latest = useRef({ load, turn: 0 });
  latest.current.load = load;
  const reload = useCallback(() => {
    const turn = ++latest.current.turn;
    const done = (loaded: Loaded<T>): void => { if (turn === latest.current.turn) setKept({ key, loaded }); };
    latest.current.load().then((data) => { done({ state: 'ready', data }); }, (error: unknown) => {
      // The session is over and the page is covered. What is on it stays for the same person, and is fetched again when they are back.
      if (error instanceof ApiError && error.code === 'notSignedIn') return;
      done({ state: 'failed', error, data: null });
    });
  }, [key]);
  const session = useStore(renewed);
  useEffect(() => { reload(); return () => { latest.current.turn += 1; }; }, [reload, session]);
  return { ...(kept.key === key ? kept.loaded : { state: 'loading', data: null }), reload };
}
