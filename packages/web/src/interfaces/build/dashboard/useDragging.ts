import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, RefObject } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, DashboardItem, PageConfig, TableDescription } from '@toastable/shared';
import { sameContent } from '../../../drafts/sameContent.ts';
import { say } from '../../../parts/Toasts.tsx';
import { newItem } from '../new/suggest.ts';
import { partsIn } from '../publish/given.ts';
import { ITEMS_MOST } from './arrange.ts';
import { heightsOn, spotOn } from './drawn.ts';
import { followPointer } from './follow.ts';
import { orderWhile, shifted } from './lines.ts';
import type { Point, Size } from './lines.ts';
import type { ItemAt } from '../draft/again.ts';
import { itemsIn } from '../draft/again.ts';
import type { Arranging } from './useArranging.ts';
import { useGliding } from './useGliding.ts';

export type Kind = DashboardItem['kind'];
type Items = readonly DashboardItem[];
type Press = PointerEvent<HTMLElement>;
/** What is dragged, or was let go a moment ago. */
export interface Held {
  /** The item that is moved. null: a new one. */ from: number | null; kind: Kind;
  /** Where it would stand among the others. null: nowhere, and letting go does nothing. */ place: number | null; size: Size | null;
  /** `asking`: of which table. `dropped`: it is in the draft, and the page isn't drawn with it yet. */ phase: 'held' | 'asking' | 'dropped';
  /** What was on the page: when it was pressed, or for a new one as soon as it was looked at. */ items: Items | null; start: Point; isTouch: boolean;
}
/** `held` null: it was clicked, and comes behind everything that is there by then. */
interface Asking { anchor: Element | DOMRect; kind: Kind; held: Held | null }
export interface Dragging {
  held: Held | null; /** What follows the pointer. */ card: RefObject<HTMLDivElement | null>;
  asking: Asking | null; /** The tables that are on the page already come first. */ tables: readonly TableDescription[]; onAnswer: (table: TableDescription) => void; onNoAnswer: () => void;
  isFull: boolean; canAdd: (kind: Kind) => boolean; /** With several tables it asks. */ asks: (kind: Kind) => boolean;
  /** A click adds it behind the others. */ onAdd: (kind: Kind, anchor: Element) => void; onNew: (kind: Kind) => (event: Press) => void;
  onTitle: (index: number) => (event: Press) => void; onHandle: (index: number) => (event: Press) => void;
  /** Which one comes first while something is dragged. */ orderOf: (index: number) => number | undefined;
}
interface Around { base: BaseDescription; /** The draft. */ config: PageConfig; /** What is on the screen, and whether that is the draft already. */ drawn: PageConfig; isDrawn: boolean; arranging: Arranging; choose: (item: ItemAt) => void }

/** Dragging new things onto a dashboard, and what is there to another place. The page shows live where it would stand; it is one change, made at the end. */
export function useDragging({ base, config, drawn, isDrawn, arranging: { grid, add, move, focusOn }, choose }: Around): Dragging {
  const [kept, setHeld] = useState<Held | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const cancel = useRef<() => void>(() => {});
  const isLifted = useRef(false);
  const latest = useRef({ items: itemsIn(drawn), isDrawn });
  latest.current = { items: itemsIn(drawn), isDrawn };
  // When somebody else changes the page meanwhile, the places mean something else. And what was let go stands where it belongs once the page is drawn with it.
  const held = kept && (kept.items === null || sameContent(kept.items, itemsIn(drawn))) && !(kept.phase === 'dropped' && isDrawn) ? kept : null;
  const isOutdated = kept !== null && held === null;
  useEffect(() => { if (isOutdated) { cancel.current(); setHeld(null); setAsking(null); } }, [isOutdated]);
  useGliding(grid, held);
  useEffect(() => {
    // Only a listener that is there before the finger can keep the page from scrolling.
    const keep = (event: TouchEvent): void => { if (isLifted.current) event.preventDefault(); };
    addEventListener('touchmove', keep, { passive: false });
    return () => { removeEventListener('touchmove', keep); cancel.current(); };
  }, []);

  const used = new Set(partsIn(config).map(({ source }) => source.tableId));
  const tables = base.tables.toSorted((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)));
  const asks = (kind: Kind): boolean => tables.length > 1 && newItem(kind, null, base) === null;
  const finish = (item: DashboardItem | null, from: Held | null): void => {
    const isAdded = item !== null && add(item, from?.items && from.place !== null ? { items: from.items, index: from.place } : null);
    setHeld(isAdded && from ? { ...from, phase: 'dropped' } : null);
    if (!item) say(t('It has no field that makes groups.'));
  };
  const put = (kind: Kind, anchor: Element | DOMRect, from: Held | null): void => {
    if (!asks(kind)) { finish(newItem(kind, tables[0] ?? null, base), from); return; }
    if (from) setHeld({ ...from, phase: 'asking' });
    setAsking({ kind, anchor, held: from });
  };
  const press = (event: Press, from: number | null, kind: Kind, more: { mustRest: boolean; onTap?: () => void }): void => {
    // The item that is seen has to be the one of the draft.
    if (event.button !== 0 || !event.isPrimary || (from !== null && !isDrawn)) return;
    cancel.current();
    const like = from === null ? [null, ...tables].map((table) => newItem(kind, table, base)).find((item) => item !== null) ?? { kind, width: 6, height: 'low' as const } : itemsIn(drawn)[from];
    if (!like) return;
    let heights: number[] = [];
    let isMeasured = false;
    let hasLeft = from === null;
    // What is moved is the one that was pressed, so it is said by what stood there then, and not when the pointer first moves.
    let now: Held = { from, kind, place: from, size: null, phase: 'held', items: from === null ? null : itemsIn(drawn), start: { x: event.clientX, y: event.clientY }, isTouch: event.pointerType === 'touch' };
    const look = (at: Point): void => {
      if (card.current) card.current.style.translate = shifted(at);
      if (!grid.current || (now.items === null && !latest.current.isDrawn)) return;
      const items = now.items ?? latest.current.items;
      if (!isMeasured) heights = heightsOn(grid.current, items.length);
      const spot = spotOn(grid.current, { items, heights, from, like }, at, hasLeft ? null : from);
      const place = spot?.place ?? from;
      hasLeft ||= place !== from;
      if (isMeasured && place === now.place && spot?.size.columns === now.size?.columns) return;
      isMeasured = true;
      now = { ...now, items, place, size: spot?.size ?? null };
      setHeld(now);
    };
    const end = (): void => { isLifted.current = false; };
    cancel.current = followPointer(event.nativeEvent, event.currentTarget, {
      mustRest: more.mustRest, onTap: more.onTap,
      onLift: () => { isLifted.current = true; setHeld(now); },
      onMove: look, onCancel: () => { end(); setHeld(null); },
      onDrop: (at) => {
        look(at);
        end();
        const { place, items } = now;
        if (place === null || place === from || !items || !sameContent(items, latest.current.items)) { setHeld(null); return; }
        if (from !== null) {
          const to = move({ items, index: from }, place);
          setHeld(to === null ? null : { ...now, phase: 'dropped' });
          if (to !== null) focusOn(to);
          return;
        }
        // Letting go would close at once what opens at the same moment.
        if (asks(kind)) setTimeout(() => { put(kind, new DOMRect(at.x, at.y), now); }); else put(kind, new DOMRect(at.x, at.y), now);
      },
    });
  };
  const isFull = itemsIn(config).length >= ITEMS_MOST;
  return {
    held, card, asking, tables, isFull, asks,
    canAdd: (kind) => !isFull && (tables.length > 0 || newItem(kind, null, base) !== null),
    onAnswer: (table) => { if (asking) finish(newItem(asking.kind, table, base), asking.held); },
    onNoAnswer: () => { setAsking(null); setHeld(null); },
    onAdd: (kind, anchor) => { put(kind, anchor, null); },
    onNew: (kind) => (event) => { press(event, null, kind, { mustRest: false }); },
    onTitle: (index) => (event) => { const item = itemsIn(drawn)[index]; if (item) press(event, index, item.kind, { mustRest: true }); },
    onHandle: (index) => (event) => { const item = itemsIn(drawn)[index]; if (item) { event.currentTarget.focus(); press(event, index, item.kind, { mustRest: false, onTap: () => { choose({ items: itemsIn(drawn), index }); } }); } },
    orderOf: (index) => (held && held.place !== null ? orderWhile(index, held.from, held.place) : undefined),
  };
}
