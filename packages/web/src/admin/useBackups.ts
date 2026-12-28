import { useCallback, useEffect, useRef, useState } from 'react';
import type { BackupsAnswer, BackupsInput } from '@sharetable/shared';
import { call } from '../api/call.ts';

export interface BackupsNow { now: BackupsAnswer; /** Shows this answer as soon as it is there. */ show: (asked: Promise<BackupsAnswer>) => Promise<void>; change: (body: BackupsInput) => Promise<void> }
/** The copies as they are now, asked again and again, more often while one is being made. */
export function useBackups(first: BackupsAnswer): BackupsNow {
  const [now, setNow] = useState(first);
  const turn = useRef(0);
  /** An answer from before a change must not undo what the change shows. */
  const show = useCallback(async (asked: Promise<BackupsAnswer>): Promise<void> => {
    const mine = ++turn.current;
    const answer = await asked;
    if (mine === turn.current) setNow(answer);
  }, []);
  useEffect(() => { void show(Promise.resolve(first)); }, [first, show]);
  const isRunning = now.running !== null;
  useEffect(() => {
    // Beside a copy that is being made, one by the clock can begin at any time.
    const timer = setInterval(() => { if (!document.hidden) show(call('readBackups')).catch(() => { /* The next look may work. */ }); }, isRunning ? 700 : 30_000);
    return () => { clearInterval(timer); };
  }, [isRunning, show]);
  return { now, show, change: async (body) => { await show(call('updateBackups', { body })); } };
}
