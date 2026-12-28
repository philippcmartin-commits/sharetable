import { useEffect, useRef } from 'react';
import { createStore } from '../state/store.ts';
import type { TableData } from './TableData.ts';

/** `run`: what "New record" does in the view that is on the screen. null: nothing can be made there. `hasBar`: a bar above it has the button. */
interface Adder { run: (() => void) | null; hasBar: boolean }
export const newAdder = () => createStore<Adder>({ run: null, hasBar: false });

/** Whoever shows the records says how a new one is made. */
export function useAdder({ adder }: Pick<TableData, 'adder'>, add: (() => void) | null): void {
  const latest = useRef(add);
  latest.current = add;
  const isThere = add !== null;
  useEffect(() => {
    if (!isThere) return undefined;
    const run = (): void => { latest.current?.(); };
    adder.set((now) => ({ ...now, run }));
    // Another view can be there already.
    return () => { adder.set((now) => (now.run === run ? { ...now, run: null } : now)); };
  }, [adder, isThere]);
}
