import { useEffect, useMemo, useRef, useState } from 'react';
import type { Known, TableData } from '../table/TableData.ts';
import type { Lines } from './lines.ts';

/** Records with a tick. After "all", `ids` are those without one, so nobody has to load 50,000 records for a click. */
interface Ticks { isAll: boolean; ids: ReadonlySet<string> }
const NONE: Ticks = { isAll: false, ids: new Set() };

/** `selects`: goes up when search or filter choose other records. A tick on something that is out of sight would delete it unseen. */
export function useChecked(data: TableData, lines: Lines, selects: number) {
  const [ticks, setTicks] = useState<Ticks>(NONE);
  const lastPlace = useRef<number | null>(null);
  useEffect(() => { setTicks(NONE); }, [data, selects]);
  return useMemo(() => {
    const has = (id: string): boolean => ticks.ids.has(id) !== ticks.isAll;
    /** In the order of the list, loaded if need be. */
    const records = async (): Promise<Known[]> => {
      const places = ticks.isAll ? [] : [...ticks.ids].flatMap((id) => data.placeOf(id) ?? []).sort((a, b) => a - b);
      const release = data.hold();
      // One that was ticked long ago can be out of memory again.
      try { return (await data.fetch(places.length > 0 && places.length === ticks.ids.size ? places : lines.places(0, Infinity))).flatMap((record) => (record && has(record.id) ? [record] : [])); } finally { release(); }
    };
    return {
      has, isAll: ticks.isAll && ticks.ids.size === 0, count: ticks.isAll ? lines.shown - ticks.ids.size : ticks.ids.size,
      clear(): void { setTicks(NONE); },
      toggleAll(): void { setTicks((before) => (before.isAll ? NONE : { isAll: true, ids: new Set() })); },
      /** With Shift, everything since the last one gets the same tick. */
      toggle(place: number, extend: boolean): void {
        const record = data.at(place);
        if (!record) return;
        const on = !has(record.id);
        const from = extend && lastPlace.current !== null ? lastPlace.current : place;
        lastPlace.current = place;
        const chosen = lines.places(Math.min(from, place), Math.max(from, place)).flatMap((one) => data.at(one)?.id ?? []);
        setTicks(({ isAll, ids }) => {
          const next = new Set(ids);
          for (const id of chosen) if (on === isAll) next.delete(id); else next.add(id);
          return { isAll, ids: next };
        });
      },
      records,
      ids: async (): Promise<string[]> => (ticks.isAll ? (await records()).map(({ id }) => id) : [...ticks.ids]),
    };
  }, [ticks, data, lines]);
}
