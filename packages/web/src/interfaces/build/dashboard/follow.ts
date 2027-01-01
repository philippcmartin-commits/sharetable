import type { Point } from './lines.ts';

/** A click with a shaking hand moves nothing. */
const LEAST = 6;
/** A finger that moves scrolls. One that rests for a moment picks something up. */
const REST_MS = 350;
const EDGE = 40;
/** So far outside of the page it still counts, because whoever wants to scroll goes over the edge. */
const OVER = 24;

interface Following {
  /** For a finger on something that also scrolls the page. */ mustRest: boolean;
  onLift: () => void; /** Also while the pointer rests and the page scrolls below it. */ onMove: (at: Point) => void; onDrop: (at: Point) => void; onCancel: () => void;
  /** It was let go without having been moved. */ onTap?: (() => void) | undefined;
}
/** Dragging with a mouse, a pen or a finger, from where it is pressed. Escape ends it, and so does letting go where the page doesn't hear of it. Gives back what ends it from outside. */
export function followPointer({ pointerId, pointerType, clientX, clientY }: PointerEvent, target: Element, { mustRest, onLift, onMove, onDrop, onCancel, onTap }: Following): () => void {
  const from: Point = { x: clientX, y: clientY };
  const waits = mustRest && pointerType === 'touch';
  const over = new AbortController();
  let at = from;
  let isLifted = false;
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = (): void => { over.abort(); clearTimeout(timer); cancelAnimationFrame(frame); };
  const cancel = (): void => { if (over.signal.aborted) return; stop(); if (isLifted) onCancel(); };
  const again = (): void => { onMove(at); frame = requestAnimationFrame(again); };
  // What was pressed can be gone by now, because the page has changed.
  const lift = (): void => { if (!target.isConnected) { cancel(); return; } isLifted = true; clearTimeout(timer); target.setPointerCapture(pointerId); noClick(); onLift(); again(); };
  if (waits) timer = setTimeout(lift, REST_MS);
  const hear = <K extends keyof WindowEventMap>(name: K, then: (event: WindowEventMap[K]) => void): void => { addEventListener(name, then, { signal: over.signal, capture: true }); };
  hear('pointermove', (event) => {
    if (event.pointerId !== pointerId) return;
    // Let go over another window, or while another button is still down. A finger that moves is always down.
    if (pointerType !== 'touch' && (event.buttons & 1) === 0) { cancel(); return; }
    at = { x: event.clientX, y: event.clientY };
    if (isLifted || Math.hypot(at.x - from.x, at.y - from.y) < LEAST) return;
    if (waits) stop(); else lift();
  });
  hear('pointerup', (event) => {
    if (event.pointerId !== pointerId) return;
    stop();
    if (isLifted) onDrop({ x: event.clientX, y: event.clientY }); else onTap?.();
  });
  hear('pointercancel', (event) => { if (event.pointerId === pointerId) cancel(); });
  // The browser first takes a finger away from whatever is below it, and that isn't the end.
  hear('lostpointercapture', (event) => { if (event.pointerId === pointerId && isLifted && (event.target === target || !target.isConnected)) cancel(); });
  hear('blur', (event) => { if (event.target === window) cancel(); });
  hear('keydown', (event) => { if (event.key === 'Escape' && isLifted) { event.preventDefault(); event.stopPropagation(); cancel(); } });
  // A finger that rests would open the menu of the browser.
  hear('contextmenu', (event) => { if (isLifted || waits) event.preventDefault(); });
  return cancel;
}
/** The browser still sends a click at the end. It does nothing, also when Escape came first. A key that presses a button has no pointer. */
function noClick(): void {
  const over = new AbortController();
  addEventListener('click', (event) => { if (event.detail > 0) { event.preventDefault(); event.stopPropagation(); } }, { signal: over.signal, capture: true });
  addEventListener('pointerdown', () => { over.abort(); }, { signal: over.signal, capture: true });
}

export const isOver = ({ left, top, right, bottom }: Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>, { x, y }: Point): boolean => x >= left && x <= right && y >= top - OVER && y <= bottom + OVER;
/** Pixels to scroll at the upper or lower edge, the more the nearer. */
export const scrollBy = ({ top, bottom }: Pick<DOMRect, 'top' | 'bottom'>, y: number): number => (y < top + EDGE ? y - top - EDGE : y > bottom - EDGE ? y - bottom + EDGE : 0) / 3;
