import { useCallback, useEffect, useRef } from 'react';

/** A question that can take long, and that nobody waits for any more once they go back or away. Then it ends without a word. */
export function useStoppable(): { ask: (work: (signal: AbortSignal) => Promise<void>) => Promise<void>; stop: () => void } {
  const running = useRef<AbortController | null>(null);
  const stop = useCallback(() => { running.current?.abort(); }, []);
  useEffect(() => stop, [stop]);
  const ask = useCallback(async (work: (signal: AbortSignal) => Promise<void>) => {
    stop();
    const { signal } = running.current = new AbortController();
    try { await work(signal); } catch (error) { if (!signal.aborted) throw error; }
  }, [stop]);
  return { ask, stop };
}
