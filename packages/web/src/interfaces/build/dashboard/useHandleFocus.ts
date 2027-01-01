import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { DashboardItem } from '@toastable/shared';
import { focusSettings } from '../building.ts';
import { again, itemsIn } from '../draft/again.ts';
import type { ItemAt } from '../draft/again.ts';
import type { OpenPageDraft } from '../draft/OpenPageDraft.ts';

interface Around { open: OpenPageDraft; grid: RefObject<HTMLDivElement | null>; /** What is on the screen, and whether that is the draft already. */ seen: readonly DashboardItem[]; isDrawn: boolean }
/**
 * Keeps the keyboard on the item that it was on. Handles are drawn by place, so once something comes, goes or moves, the same button belongs to another item, and the next key would hit that one.
 * Gives back what asks for the focus on the item that stands at a place in the draft now.
 */
export function useHandleFocus({ open, grid, seen, isDrawn }: Around): (index: number) => void {
  const was = useRef(seen);
  const asked = useRef<{ item: ItemAt; from: Element | null } | null>(null);
  // Read before the page is drawn anew: afterwards the button can be gone.
  const before = document.activeElement;
  const isInside = before !== null && (grid.current?.contains(before) ?? false);
  const held = isInside && before instanceof HTMLElement && before.dataset['handle'] !== undefined ? Number(before.dataset['handle']) : null;
  useLayoutEffect(() => {
    const items = was.current;
    was.current = seen;
    const now = document.activeElement;
    // Whoever has gone to something beside the dashboard meanwhile stays there.
    const isFree = !now || now === document.body || (grid.current?.contains(now) ?? false);
    const find = (item: ItemAt): number | null => again(open.state.get().history, item, seen);
    const go = (index: number, preventScroll: boolean): void => {
      const handle = grid.current?.querySelector<HTMLElement>(`[data-handle="${index}"]`);
      if (handle && handle !== document.activeElement) handle.focus({ preventScroll });
    };
    const ask = asked.current;
    const hasGoneOn = isInside && before !== ask?.from;
    if (isDrawn || hasGoneOn) asked.current = null;
    if (ask && isFree && !hasGoneOn) {
      const index = find(ask.item);
      if (index !== null) { go(index, false); ask.from = document.activeElement; return; }
      if (isDrawn) { focusSettings(); return; }
    }
    if (held === null || items === seen || !isFree) return;
    const index = find({ items, index: held });
    if (index === null) focusSettings(); else go(index, true);
  }, [seen, isDrawn, open.draft]); // eslint-disable-line react-hooks/exhaustive-deps
  return (index) => { asked.current = { item: { items: itemsIn(open.draft), index }, from: document.activeElement }; };
}
