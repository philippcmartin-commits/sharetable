import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent, RefObject } from 'react';

export interface Point { x: number; y: number }
export interface DragActions<T> {
  /** What a press here would move. null: nothing, so it is a click as usual. */ grab(target: Element, at: Point): T | null;
  onStart(what: T, at: Point): void;
  /** Also while the pointer rests and something scrolls below it. */ onMove(what: T, at: Point): void;
  onDrop(what: T, at: Point): void; onCancel(): void;
  /** What scrolls when the pointer is at its edge. */ scrollers?(at: Point): readonly (Element | null | undefined)[];
}
const LEAST = 4;
/** A finger that moves scrolls. One that rests for a moment picks something up. */ const REST_MS = 350;
const EDGE = 40;
const beyond = (at: number, from: number, to: number): number => (at < from + EDGE ? at - from - EDGE : at > to - EDGE ? at - to + EDGE : 0);

/** Dragging with a mouse, a pen or a finger inside one element. Escape ends it and changes nothing. The click after it does nothing. */
export function useDrag<T>(frame: RefObject<HTMLElement | null>, actions: DragActions<T>) {
  const latest = useRef(actions);
  latest.current = actions;
  const drag = useRef<{ what: T; from: Point; at: Point; pointer: number; isOn: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const request = useRef(0);
  const justDropped = useRef(false);

  const stop = (): void => { clearTimeout(drag.current?.timer); drag.current = null; cancelAnimationFrame(request.current); request.current = 0; };
  const stopNow = useRef(stop);
  stopNow.current = stop;
  useEffect(() => {
    const element = frame.current;
    // Only a listener like this can keep the page from scrolling once something is picked up.
    const hold = (event: TouchEvent): void => { if (drag.current?.isOn) event.preventDefault(); };
    const escape = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape' || !drag.current?.isOn) return;
      event.preventDefault(); event.stopPropagation();
      stopNow.current();
      latest.current.onCancel();
    };
    element?.addEventListener('touchmove', hold, { passive: false });
    addEventListener('keydown', escape, true);
    return () => { element?.removeEventListener('touchmove', hold); removeEventListener('keydown', escape, true); stopNow.current(); };
  }, [frame]);

  const follow = (): void => {
    const now = drag.current;
    if (!now?.isOn) return;
    for (const scroller of latest.current.scrollers?.(now.at) ?? []) {
      if (!scroller) continue;
      const box = scroller.getBoundingClientRect();
      const across = scroller.scrollWidth > scroller.clientWidth ? beyond(now.at.x, box.left, box.right) : 0;
      const down = scroller.scrollHeight > scroller.clientHeight ? beyond(now.at.y, box.top, box.bottom) : 0;
      scroller.scrollBy(across / 3, down / 3);
    }
    latest.current.onMove(now.what, now.at);
    request.current = requestAnimationFrame(follow);
  };
  const begin = (): void => {
    const now = drag.current;
    if (!now || now.isOn) return;
    now.isOn = true;
    clearTimeout(now.timer);
    frame.current?.setPointerCapture(now.pointer);
    latest.current.onStart(now.what, now.at);
    follow();
  };
  return {
    onPointerDown(event: PointerEvent<HTMLElement>): void {
      justDropped.current = false;
      if (event.button !== 0 || !event.isPrimary) return;
      const at = { x: event.clientX, y: event.clientY };
      const what = latest.current.grab(event.target as Element, at);
      if (what === null) return;
      drag.current = { what, from: at, at, pointer: event.pointerId, isOn: false, ...(event.pointerType === 'touch' ? { timer: setTimeout(begin, REST_MS) } : {}) };
    },
    onPointerMove(event: PointerEvent): void {
      const now = drag.current;
      if (!now || event.pointerId !== now.pointer) return;
      now.at = { x: event.clientX, y: event.clientY };
      if (now.isOn || Math.hypot(now.at.x - now.from.x, now.at.y - now.from.y) < LEAST) return;
      if (event.pointerType === 'touch') stop(); else begin();
    },
    onPointerUp(event: PointerEvent): void {
      const now = drag.current;
      stop();
      if (!now?.isOn) return;
      justDropped.current = true;
      latest.current.onDrop(now.what, { x: event.clientX, y: event.clientY });
    },
    onPointerCancel(): void { const wasOn = drag.current?.isOn; stop(); if (wasOn) latest.current.onCancel(); },
    onClickCapture(event: MouseEvent): void { if (justDropped.current) { justDropped.current = false; event.preventDefault(); event.stopPropagation(); } },
    /** A long press would open the menu of the browser. */ onContextMenuCapture(event: MouseEvent): void { if (drag.current?.isOn) { event.preventDefault(); event.stopPropagation(); } },
    onDragStart(event: { preventDefault(): void }): void { event.preventDefault(); },
  };
}
