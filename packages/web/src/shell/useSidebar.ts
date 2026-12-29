import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { focusPage } from '../parts/focusBack.ts';
import { useMedia } from '../parts/useMedia.ts';
import { modals } from '../parts/useModal.ts';
import { pathOf } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { isSidebarClosed, keepSidebar } from './keptSidebar.ts';

/** What counts as another page. A record is only opened beside the one that is there. */
const pageOf = (place: Place): string => pathOf(place.page === 'base' ? { ...place, recordId: null } : place.page === 'interface' ? { ...place, recordId: null, item: null, filter: null } : place);

/** Whether the sidebar is open, and where the focus goes when it opens, closes, or leads somewhere else. `isOver`: it lies over the page, on a small screen. */
export function useSidebar(place: Place, userId: string): { isOpen: boolean; isOver: boolean; show: () => void; hide: () => void } {
  const isNarrow = useMedia('(max-width: 799px)');
  const [isOpen, setOpen] = useState(!isNarrow && !isSidebarClosed(userId));
  /** Where the focus belongs as soon as it is there. */
  const wanted = useRef<'sidebar' | 'button' | null>(null);
  const isOver = isOpen && isNarrow;
  const page = pageOf(place);
  const last = useRef(page);

  // A window that becomes narrow, or a tablet that is turned: the sidebar would lie over everything.
  useEffect(() => { setOpen(!isNarrow && !isSidebarClosed(userId)); }, [isNarrow, userId]);
  useEffect(() => { if (isNarrow) setOpen(false); }, [isNarrow, place]);
  useLayoutEffect(() => {
    if (wanted.current === 'sidebar') document.getElementById('sidebar')?.focus();
    if (wanted.current === 'button') document.getElementById('show-sidebar')?.focus();
    wanted.current = null;
  }, [isOpen]);
  // The link that led here is gone, or part of another page.
  useEffect(() => {
    // While the sidebar lies over it, the page can't have the focus. It closes at once.
    if (last.current === page || isOver) return;
    last.current = page;
    if (modals.get().length === 0 && !document.getElementById('main')?.contains(document.activeElement)) focusPage();
  }, [page, isOver]);

  const turn = (next: boolean): void => {
    wanted.current = next ? 'sidebar' : 'button';
    setOpen(next);
    if (!isNarrow) keepSidebar(userId, next);
  };
  const [show, hide] = [() => { turn(true); }, () => { turn(false); }];
  useEffect(() => {
    if (!isOver) return undefined;
    const pressed = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || modals.get().length > 0 || document.querySelector(':popover-open')) return;
      event.preventDefault();
      wanted.current = 'button';
      setOpen(false);
    };
    document.addEventListener('keydown', pressed);
    return () => { document.removeEventListener('keydown', pressed); };
  }, [isOver]);
  return { isOpen, isOver, show, hide };
}
