import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Day } from '../dates/days.ts';

/** How much there is to scroll before new days are put on one side and taken away on the other. */ const SCREENS = 24;
/** Drawn again after so many pixels. */ const STEP = 8;
/** `origin`: the day at the left edge of all that can be scrolled. `left`: how far it is scrolled, rounded. `room`: width of the visible days. */
interface Axis { origin: Day; left: number; width: number; room: number }

/**
 * Time from left to right. It has no end: near an edge the days move over by half of it, and the scroll position with them in the same moment,
 * so nothing is seen of it. `names`: the column at the left that stays.
 */
export function useTimeAxis(scroller: RefObject<HTMLElement | null>, names: RefObject<HTMLElement | null>, dayWidth: number, begin: Day) {
  const [axis, setAxis] = useState<Axis>(() => ({ origin: begin, left: 0, width: dayWidth, room: 0 }));
  /** Where to be scrolled to once the new days are drawn. */ const target = useRef<number | null>(null);
  const latest = useRef(axis);
  latest.current = axis;
  const roomNow = useCallback((): number => Math.max(200, (scroller.current?.clientWidth ?? 1000) - (names.current?.offsetWidth ?? 0)), [scroller, names]);
  /** Shows a day at the left edge, with parts of days. */
  const put = useCallback((day: number, width: number): void => {
    const room = roomNow();
    const origin = Math.floor(day - (room / width) * (SCREENS / 2));
    target.current = (day - origin) * width;
    setAxis({ origin, left: Math.floor(target.current / STEP) * STEP, width, room });
  }, [roomNow]);
  /** The day at the left edge, with parts of days. */
  const leftDay = useCallback((): number => latest.current.origin + (scroller.current?.scrollLeft ?? 0) / latest.current.width, [scroller]);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && target.current !== null) element.scrollLeft = target.current;
    target.current = null;
  }, [axis, scroller]);
  // The first time today is a third from the left. Another scale keeps the day in the middle.
  const isFirst = useRef(true);
  useLayoutEffect(() => {
    const [room, { width }] = [roomNow(), latest.current];
    if (isFirst.current) put(begin - room / dayWidth / 3, dayWidth); else if (width !== dayWidth) put(leftDay() + room / width / 2 - room / dayWidth / 2, dayWidth);
    isFirst.current = false;
  }, [dayWidth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    let frame = 0;
    const measure = (): void => {
      frame = 0;
      const [{ width, left, room }, now] = [latest.current, roomNow()];
      const total = SCREENS * now;
      if (element.scrollLeft < now || element.scrollLeft > total - 2 * now) { put(leftDay(), width); return; }
      const next = Math.floor(element.scrollLeft / STEP) * STEP;
      if (next !== left || now !== room) setAxis((before) => ({ ...before, left: next, room: now }));
    };
    const soon = (): void => { frame ||= requestAnimationFrame(measure); };
    element.addEventListener('scroll', soon, { passive: true });
    const sized = new ResizeObserver(soon);
    sized.observe(element);
    return () => { element.removeEventListener('scroll', soon); sized.disconnect(); cancelAnimationFrame(frame); };
  }, [scroller, put, leftDay, roomNow]);

  const { origin, left, width, room } = axis;
  return {
    origin, width, room, /** The left edge of what can be seen, with parts of days. */ edge: origin + left / width,
    /** Width of all days that can be scrolled to without new ones. */ total: SCREENS * Math.max(room, 200),
    first: Math.floor(origin + left / width), last: Math.ceil(origin + (left + room + STEP) / width),
    leftDay, put, /** For moments between two drawings, as in a drag. */ dayAtX: (x: number): number => latest.current.origin + ((scroller.current?.scrollLeft ?? 0) + x) / latest.current.width,
  };
}
