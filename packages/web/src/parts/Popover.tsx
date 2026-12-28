import { useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { giveFocusBack } from './focusBack.ts';
import styles from './Popover.module.css';

const GAP = 4;
/** Where the panel goes: below the anchor, or above if there is more room, and never over the edge of the window. */
export function spotFor(anchor: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>, panel: { width: number; height: number }, room: { width: number; height: number }, end = false): { left: number; top: number } {
  const wanted = end ? anchor.right - panel.width : anchor.left;
  const left = Math.max(GAP, Math.min(wanted, room.width - panel.width - GAP));
  const isBelow = anchor.bottom + GAP + panel.height <= room.height || room.height - anchor.bottom >= anchor.top;
  return { left, top: Math.max(GAP, isBelow ? Math.min(anchor.bottom + GAP, room.height - panel.height - GAP) : anchor.top - panel.height - GAP) };
}

/** A panel at something on the screen. A click elsewhere or Escape closes it. Panels can open from panels. */
export function Popover({ anchor, onClose, children, end = false, label, onKeyDown }: {
  anchor: Element | DOMRect; onClose: () => void; children: ReactNode; /** Its right edge at the right edge of the anchor. */ end?: boolean; label: string; onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const open = panel.current;
    if (!open) return undefined;
    const back = document.activeElement;
    const put = (): void => {
      const at = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
      const { left, top } = spotFor(at, open.getBoundingClientRect(), { width: innerWidth, height: innerHeight }, end);
      open.style.left = `${left}px`;
      open.style.top = `${top}px`;
    };
    const toggled = (event: Event): void => { if ((event as ToggleEvent).newState === 'closed') close.current(); };
    open.showPopover();
    put();
    open.addEventListener('toggle', toggled);
    const sized = new ResizeObserver(put);
    sized.observe(open);
    (open.querySelector<HTMLElement>('[autofocus], input, [role="menuitem"], [role="option"], button') ?? open).focus({ preventScroll: true });
    return () => {
      sized.disconnect();
      open.removeEventListener('toggle', toggled);
      const isInside = open.contains(document.activeElement) || document.activeElement === document.body;
      if (!isInside) return;
      // The panel is still there at this moment, and so is the focus in it.
      (document.activeElement as HTMLElement | null)?.blur();
      giveFocusBack(back, anchor instanceof Element ? anchor : null);
    };
  }, [anchor, end]);
  return <div ref={panel} popover="auto" role="dialog" aria-label={label} tabIndex={-1} className={styles['popover']} onKeyDown={(event) => { onKeyDown?.(event); event.stopPropagation(); }}>{children}</div>;
}
