import { useEffect, useState } from 'react';
import type { Stopped } from './Frame.tsx';
import { forgetStuck, freeIn, gotStuck } from './lastTime.ts';

export interface RunningState {
  /** Another number: it begins anew. */ run: number; /** Why it was ended. null: it wasn't. */ stopped: Stopped | null;
  /** It got stuck here the last time. */ asks: boolean; /** The browser still ends one that hung. It begins by itself afterwards. */ waits: boolean;
  start: () => void; stop: (why: Stopped) => void;
}
/** Whether the extension at this place runs, was ended, or waits for a yes. */
export function useRunning(place: string): RunningState {
  const [run, setRun] = useState(0);
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const [asks, setAsks] = useState(() => gotStuck(place));
  const [freeAt, setFreeAt] = useState(() => Date.now() + freeIn(place));
  const [waits, setWaits] = useState(() => freeIn(place) > 0);
  useEffect(() => {
    if (!waits) return undefined;
    const timer = setTimeout(() => { setWaits(false); }, Math.max(0, freeAt - Date.now()));
    return () => { clearTimeout(timer); };
  }, [waits, freeAt]);
  const start = (): void => {
    const ms = freeIn(place);
    forgetStuck(place);
    setFreeAt(Date.now() + ms);
    setWaits(ms > 0);
    setAsks(false);
    setStopped(null);
    setRun((times) => times + 1);
  };
  return { run, stopped, asks, waits, start, stop: setStopped };
}
