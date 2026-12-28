import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Tops } from './Tops.ts';
import { useSeen } from '../useSeen.ts';

interface Rows {
  /** Another one: the rows stand elsewhere. */ order: unknown; count: number;
  /** What tells rows apart when the order is new. null: gone, undefined: not loaded yet. */ idAt(index: number): string | null | undefined; indexOf(id: string): number | null;
}
const OVERSCAN = 400;
/** So long after rushing through a list the cards are drawn again. */ const SETTLE_MS = 80;
/**
 * Which rows are drawn and where, for rows whose heights are only known when they are drawn. `list`: its children are the rows, with their
 * index in `data-index`. What is on the screen stays there when rows above it turn out higher, or when the order is new.
 */
export function useRows(scroller: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>, { order, count, idAt, indexOf }: Rows, estimate: number) {
  const viewport = useSeen(scroller);
  // Whoever moves by more than a screen from one drawing to the next can't read anything. Then only places are drawn, without what is in them.
  const [settled, setSettled] = useState(viewport.top);
  const isRushing = Math.abs(viewport.top - settled) > viewport.height;
  useEffect(() => {
    if (!isRushing) { setSettled(viewport.top); return undefined; }
    const timer = setTimeout(() => { setSettled(viewport.top); }, SETTLE_MS);
    return () => { clearTimeout(timer); };
  }, [viewport.top, isRushing]);
  const [, setMeasured] = useState(0);
  const heights = useRef(new Map<string, number>());
  const tops = useMemo(() => {
    const next = new Tops(count, estimate);
    if (heights.current.size > 0) for (let index = 0; index < count; index += 1) { const height = heights.current.get(idAt(index) ?? ''); if (height !== undefined) next.set(index, height); }
    return next;
  }, [order, count, estimate]); // eslint-disable-line react-hooks/exhaustive-deps
  const anchor = useRef<{ id: string; offset: number } | null>(null);
  const latest = useRef({ tops, idAt });
  latest.current = { tops, idAt };
  const [note] = useState(() => (): void => {
    const element = scroller.current;
    if (!element) return;
    const now = latest.current;
    const index = now.tops.indexAt(element.scrollTop);
    const id = index < 0 ? null : now.idAt(index);
    // At the very top someone wants to see what comes in there.
    anchor.current = id && element.scrollTop > 0 ? { id, offset: element.scrollTop - now.tops.topOf(index) } : null;
  });
  useEffect(() => {
    const element = scroller.current;
    element?.addEventListener('scroll', note, { passive: true });
    return () => { element?.removeEventListener('scroll', note); };
  }, [scroller, note]);
  useLayoutEffect(() => {
    const index = anchor.current && indexOf(anchor.current.id);
    if (scroller.current && anchor.current && index !== null) scroller.current.scrollTop = tops.topOf(index) + anchor.current.offset;
  }, [tops]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const [element, rows] = [scroller.current, list.current];
    // In a dialog that is only about to open nothing has a height.
    if (!element || !rows || element.clientHeight === 0) return;
    const found = [...rows.querySelectorAll<HTMLElement>(':scope > [data-index]:not([data-blank])')].map((row) => ({ index: Number(row.dataset['index']), height: row.offsetHeight }));
    let [above, isChanged] = [0, false];
    const { scrollTop } = element;
    for (const { index, height } of found.sort((a, b) => a.index - b.index)) {
      const isAbove = tops.topOf(index) + tops.heightOf(index) - above <= scrollTop;
      const by = tops.set(index, height);
      const id = idAt(index);
      if (id) heights.current.set(id, height);
      if (by === 0) continue;
      isChanged = true;
      if (isAbove) above += by;
    }
    if (!isChanged) return;
    if (above !== 0) element.scrollTop = scrollTop + above;
    note();
    setMeasured((before) => before + 1);
  });
  /** Scrolls as little as possible until the whole row can be seen. */
  const reveal = (index: number): void => {
    const element = scroller.current;
    if (!element) return;
    const [top, height] = [tops.topOf(index), tops.heightOf(index)];
    if (top < element.scrollTop) element.scrollTop = top; else if (top + height > element.scrollTop + element.clientHeight) element.scrollTop = Math.min(top, top + height - element.clientHeight);
  };
  const [first, last] = [Math.max(0, tops.indexAt(viewport.top - OVERSCAN)), tops.indexAt(viewport.top + viewport.height + OVERSCAN)];
  return { tops, first, last, isRushing, reveal, /** The first one that can be seen. */ firstShown: () => tops.indexAt(scroller.current?.scrollTop ?? 0) };
}
