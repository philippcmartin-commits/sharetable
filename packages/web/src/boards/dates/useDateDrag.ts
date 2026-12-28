import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Known, TableData } from '../../table/TableData.ts';
import { cardAt } from '../cards/Card.tsx';
import { useDrag } from '../useDrag.ts';
import type { DragActions, Point } from '../useDrag.ts';
import type { Day } from './days.ts';
import { valueOn } from './spans.ts';
import type { Dated } from './spans.ts';
import type { Change, Dates, DatedItem } from './useDates.ts';

type What = { change: Change; item: DatedItem; from: Day } | { change: 'place'; record: Known };
interface Options {
  dates: Dates; dated: Dated; data: TableData; /** Records without a date, which can be put on a day. */ undated: TableData | null;
  dayAt: (at: Point) => Day | null; onDropped: (id: string) => void; scrollers?: DragActions<What>['scrollers'];
}
/** Moves bars from day to day, and their edges, and puts records without a date on a day. */
export function useDateDrag(frame: RefObject<HTMLElement | null>, { dates, dated, data, undated, dayAt, onDropped, scrollers }: Options) {
  /** The record from the list at the side that is held, and the day below it. */
  const [held, setHeld] = useState<{ record: Known; over: Day | null } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const ghost = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const release = useRef<(() => void)[]>([]);
  const end = (): void => { setHeld(null); setIsDragging(false); for (const one of release.current.splice(0)) one(); };
  useEffect(() => () => { for (const one of release.current.splice(0)) one(); }, []);
  const drag = useDrag<What>(frame, {
    grab: (target, at) => {
      const card = cardAt(target);
      if (!card || card.wants === 'menu') return null;
      if (target.closest('[data-undated]')) { const record = undated?.record(card.id); return record && dates.can.move ? { change: 'place', record } : null; }
      const item = dates.items.find(({ id }) => id === card.id);
      const [edge, from] = [target.closest<HTMLElement>('[data-edge]')?.dataset['edge'], dayAt(at)];
      const change: Change = edge === 'start' || edge === 'end' ? edge : 'move';
      return item && from !== null && dates.can[change] ? { change, item, from } : null;
    },
    onStart: (what) => {
      last.current = 0;
      release.current.push(data.hold(), ...(undated ? [undated.hold()] : []));
      setIsDragging(true);
      if (what.change === 'place') setHeld({ record: what.record, over: null });
    },
    onMove: (what, at) => {
      const day = dayAt(at);
      if (what.change === 'place') {
        if (ghost.current) ghost.current.style.translate = `${at.x + 8}px ${at.y - 12}px`; // no text
        setHeld((before) => (before && before.over !== day ? { ...before, over: day } : before));
        return;
      }
      // Outside of the days the bar waits at the last one.
      const days = day === null ? last.current : day - what.from;
      if (days === last.current) return;
      last.current = days;
      const placed = dates.changed(what.item, what.change, days);
      dates.setPreview(placed && { id: what.item.id, placed });
    },
    onDrop: (what, at) => {
      end();
      const day = dayAt(at);
      if (what.change === 'place') { if (day !== null) { void dates.place(what.record, { start: valueOn(day, dated.start) }); onDropped(what.record.id); } return; }
      const placed = dates.changed(what.item, what.change, last.current);
      if (placed) { void dates.place(what.item.record, placed); onDropped(what.item.id); } else dates.setPreview(null);
    },
    onCancel: () => { end(); dates.setPreview(null); },
    ...(scrollers ? { scrollers } : {}),
  });
  return { drag, held, isDragging, ghost };
}
