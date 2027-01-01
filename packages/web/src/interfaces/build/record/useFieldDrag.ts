import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { Id } from '@toastable/shared';
import { followPointer, isOver, scrollBy } from '../dashboard/follow.ts';
import type { Point } from '../dashboard/lines.ts';
import { placeAt, placed } from './placing.ts';
import type { Beside, Box, Rows } from './placing.ts';

type FieldId = Id<'field'>;
/** From the pointer to the card that follows it. */
const AWAY = 12;

interface FieldDrag {
  /** What is held, and where it would land. `to` null: where it is, or nowhere. */ held: { id: FieldId; to: Beside | null } | null;
  /** Follows the pointer. */ card: RefObject<HTMLDivElement | null>;
  /** `mustRest`: a finger there scrolls, unless it has rested for a moment. */ onGrab: (id: FieldId, mustRest: boolean) => (event: PointerEvent<HTMLElement>) => void;
}
/** What scrolls around the fields, also while they all have room in it. */
function scrolledBy(from: HTMLElement | null): HTMLElement | null {
  for (let at = from; at; at = at.parentElement) if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  return from;
}
/** Dragging a field with mouse, pen or finger. Escape lets go of it. */
export function useFieldDrag(grid: RefObject<HTMLElement | null>, rows: Rows, move: (id: FieldId, to: Beside) => void): FieldDrag {
  const [held, setHeld] = useState<FieldDrag['held']>(null);
  const card = useRef<HTMLDivElement>(null);
  const cancel = useRef<() => void>(() => {});
  const isLifted = useRef(false);
  const latest = useRef({ rows, move });
  latest.current = { rows, move };
  useEffect(() => {
    // Only a listener that is there before the finger can keep the page from scrolling.
    const keep = (event: TouchEvent): void => { if (isLifted.current) event.preventDefault(); };
    addEventListener('touchmove', keep, { passive: false });
    return () => { removeEventListener('touchmove', keep); cancel.current(); };
  }, []);
  const boxes = (): Map<string, Box> => new Map([...grid.current?.querySelectorAll<HTMLElement>('[data-field]') ?? []].map((cell) => [cell.dataset['field'] ?? '', cell.getBoundingClientRect()]));

  const onGrab: FieldDrag['onGrab'] = (id, mustRest) => (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.stopPropagation();
    cancel.current();
    const { pointerType } = event;
    if (pointerType !== 'touch') {
      event.preventDefault();
      // Also takes it out of a field in which somebody was writing, and that is saved then.
      grid.current?.querySelector<HTMLElement>(`[data-handle="${id}"]`)?.focus({ preventScroll: true });
    }
    const around = scrolledBy(grid.current);
    let to: Beside | null = null;
    const end = (): void => { isLifted.current = false; setHeld(null); };
    /** Beside the pointer, but over a finger, and never out of the screen. */
    const follow = ({ x, y }: Point): void => {
      if (!card.current) return;
      const { offsetWidth, offsetHeight } = card.current;
      const top = pointerType === 'mouse' ? y + AWAY : y - offsetHeight - 3 * AWAY;
      // no text
      card.current.style.translate = `${Math.max(0, Math.min(x + AWAY, innerWidth - offsetWidth - AWAY))}px ${Math.max(0, Math.min(top, innerHeight - offsetHeight))}px`;
    };
    const look = (at: Point): void => {
      const frame = around?.getBoundingClientRect();
      const isInside = frame !== undefined && isOver(frame, at);
      if (around && isInside) around.scrollTop += scrollBy(frame, at.y);
      const found = isInside ? placeAt(latest.current.rows, id, boxes(), at) : null;
      const next = found && placed(latest.current.rows, id, found) !== latest.current.rows ? found : null;
      if (next?.by !== to?.by || next?.side !== to?.side) { to = next; setHeld({ id, to }); }
      follow(at);
    };
    cancel.current = followPointer(event.nativeEvent, event.currentTarget, {
      mustRest, onMove: look, onCancel: end,
      // At once, so that the card is there for the first place.
      onLift: () => { isLifted.current = true; flushSync(() => { setHeld({ id, to }); }); },
      onDrop: (at) => { look(at); end(); if (to) latest.current.move(id, to); },
    });
  };
  return { held, card, onGrab };
}
