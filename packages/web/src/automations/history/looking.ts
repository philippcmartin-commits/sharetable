import { createContext, useContext, useMemo, useState } from 'react';
import { numbersOf } from '@sharetable/shared';
import type { BaseDescription, RunView } from '@sharetable/shared';
import { namesIn } from '../readable/cells.ts';
import type { Names } from '../readable/cells.ts';
import { scopeOf } from '../values/scope.ts';
import type { Scope } from '../values/scope.ts';
import type { StepId } from '../draft/tree.ts';
import { treeOf } from './runTree.ts';
import type { RunTree } from './runTree.ts';

/** What every step of the open run needs, and which of them are open. */
interface Looking {
  base: BaseDescription; run: RunView; tree: RunTree; names: Names; scopeAt: (id: StepId) => Scope; numbers: ReadonlyMap<StepId, string>;
  isOpen: (path: string) => boolean; setOpen: (path: string, isOpen: boolean) => void;
  /** The entry of a repeating group that is shown. undefined: nobody has chosen, so the first one of the list. */ entryOf: (group: string) => number | undefined; showEntry: (group: string, index: number) => void;
}
export const LookingContext = createContext<Looking | null>(null);
export function useLooking(): Looking {
  const looking = useContext(LookingContext);
  if (!looking) throw new Error('Only inside of an open run');
  return looking;
}
/** The names and tables are those of today, the steps those of the version that ran. */
export function useLookingAt(base: BaseDescription, run: RunView): Looking {
  const [open, setOpenAt] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [entries, setEntries] = useState<ReadonlyMap<string, number>>(new Map());
  const known = useMemo(() => {
    const { definition, trigger, steps } = run;
    const scopes = new Map<StepId, Scope>();
    const scopeAt = (id: StepId): Scope => { const scope = scopes.get(id) ?? scopeOf(definition, id, base); scopes.set(id, scope); return scope; };
    return { tree: treeOf(run), names: namesIn([trigger, steps.map(({ input, output }) => [input, output])], base), scopeAt, numbers: numbersOf(definition.steps) };
  }, [base, run]);
  return {
    base, run, ...known, isOpen: (path) => open.get(path) ?? false, setOpen: (path, isOpen) => { setOpenAt((now) => (now.get(path) === isOpen ? now : new Map(now).set(path, isOpen))); },
    entryOf: (group) => entries.get(group), showEntry: (group, index) => { setEntries((now) => new Map(now).set(group, index)); },
  };
}
