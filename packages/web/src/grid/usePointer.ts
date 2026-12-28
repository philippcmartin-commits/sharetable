import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent, RefObject } from 'react';
import { FOOT, HEAD } from './sizes.ts';
import type { Spot } from './selection.ts';

interface PointerActions {
  onPick(spot: Spot, extend: boolean): void; onExtend(spot: Spot): void; onFillTo(spot: Spot): void; onFillEnd(): void;
  onEdit(spot: Spot): void; onCheck(place: number, extend: boolean): void; onOpen(place: number): void; onComments(place: number): void;
  /** Already the active cell, clicked once more. */ onAgain(spot: Spot): void; isActive(spot: Spot): boolean;
}
const EDGE = 24;
const spotAt = (x: number, y: number): Spot | null => {
  const cell = document.elementsFromPoint(x, y).find((one): one is HTMLElement => one instanceof HTMLElement && one.dataset['column'] !== undefined);
  const row = cell?.closest<HTMLElement>('[data-place]');
  return cell && row ? { place: Number(row.dataset['place']), column: Number(cell.dataset['column']) } : null;
};
/** What clicks and drags in the cells mean. With a finger, a drag scrolls and only a tap chooses. */
export function usePointer(scroller: RefObject<HTMLElement | null>, actions: PointerActions) {
  const drag = useRef<{ kind: 'choose' | 'fill'; x: number; y: number } | null>(null);
  const frame = useRef(0);
  const latest = useRef(actions);
  latest.current = actions;
  useEffect(() => () => { cancelAnimationFrame(frame.current); }, []);

  /** Runs while the button is down: scrolls at the edges and follows the pointer. */
  const follow = (): void => {
    const now = drag.current;
    const element = scroller.current;
    if (!now || !element) return;
    const box = element.getBoundingClientRect();
    const beyond = (at: number, from: number, to: number) => (at < from + EDGE ? at - from - EDGE : at > to - EDGE ? at - to + EDGE : 0);
    const [right, bottom] = [box.left + element.clientWidth, box.top + element.clientHeight];
    element.scrollBy(beyond(now.x, box.left, right) / 2, beyond(now.y, box.top + HEAD, bottom - FOOT) / 2);
    const spot = spotAt(Math.min(right - 2, Math.max(box.left + 2, now.x)), Math.min(bottom - FOOT - 2, Math.max(box.top + HEAD + 2, now.y)));
    if (spot) { if (now.kind === 'fill') latest.current.onFillTo(spot); else latest.current.onExtend(spot); }
    frame.current = requestAnimationFrame(follow);
  };
  const act = (event: MouseEvent): Spot | null => {
    const target = event.target as Element;
    if (target.closest('[data-editor], [data-press], a[href]')) return null;
    const place = Number(target.closest<HTMLElement>('[data-place]')?.dataset['place'] ?? NaN);
    if (Number.isNaN(place)) return null;
    if (target.closest('[data-check]')) { latest.current.onCheck(place, event.shiftKey); return null; }
    if (target.closest('[data-open]')) { latest.current.onOpen(place); return null; }
    if (target.closest('[data-comments]')) { latest.current.onComments(place); return null; }
    const column = target.closest<HTMLElement>('[data-column]')?.dataset['column'];
    if (column === undefined) return null;
    const spot = { place, column: Number(column) };
    if (!event.shiftKey && latest.current.isActive(spot)) latest.current.onAgain(spot); else latest.current.onPick(spot, event.shiftKey);
    return spot;
  };
  const end = (): void => {
    const now = drag.current;
    drag.current = null;
    cancelAnimationFrame(frame.current);
    if (now?.kind === 'fill') latest.current.onFillEnd();
  };
  return {
    onPointerDown(event: PointerEvent<HTMLElement>): void {
      if (event.pointerType === 'touch' || event.button !== 0) return;
      const isFill = (event.target as Element).closest('[data-handle]') !== null;
      if (!isFill && !act(event)) return;
      // Otherwise the browser would select text and take the focus away.
      event.preventDefault();
      scroller.current?.focus({ preventScroll: true });
      drag.current = { kind: isFill ? 'fill' : 'choose', x: event.clientX, y: event.clientY };
      scroller.current?.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: PointerEvent): void {
      const now = drag.current;
      if (!now || (now.x === event.clientX && now.y === event.clientY)) return;
      now.x = event.clientX; now.y = event.clientY;
      if (!frame.current) frame.current = requestAnimationFrame(follow);
    },
    onPointerUp(): void { end(); frame.current = 0; },
    onPointerCancel(): void { drag.current = null; cancelAnimationFrame(frame.current); frame.current = 0; },
    onClick(event: MouseEvent): void { if ((event.nativeEvent as globalThis.PointerEvent).pointerType === 'touch') act(event); },
    onDoubleClick(event: MouseEvent): void {
      const spot = spotAt(event.clientX, event.clientY);
      if (spot && !(event.target as Element).closest('[data-editor], [data-press], [data-check], [data-open], [data-comments]')) latest.current.onEdit(spot);
    },
  };
}
