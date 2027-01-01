import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { hasRecords, t } from '@toastable/shared';
import type { DashboardItem, PageConfig } from '@toastable/shared';
import { sameContent } from '../../../drafts/sameContent.ts';
import { sayWithUndo } from '../../../drafts/sayWithUndo.ts';
import { again, itemsIn, placeAgain } from '../draft/again.ts';
import type { ItemAt } from '../draft/again.ts';
import type { OpenPageDraft } from '../draft/OpenPageDraft.ts';
import { withPart } from '../draft/used.ts';
import { COLUMNS, heightAt, heightBeside, moved, widthAt, widthIn } from './arrange.ts';
import { followPointer } from './follow.ts';
import { useHandleFocus } from './useHandleFocus.ts';
import { HEIGHT_WORDS, ITEM_WORDS } from './words.ts';

type Items = readonly DashboardItem[];
type Size = Pick<DashboardItem, 'width' | 'height'>;
/** Every item is said by what stood there when the action began. In the draft it can stand elsewhere by now, or be gone, and then nothing is done. */
export interface Arranging {
  grid: RefObject<HTMLDivElement | null>;
  /** With the size to which something is being pulled at the moment. */ sized: (config: PageConfig) => PageConfig;
  /** `to`: its place afterwards, among the same items. Gives back its new place in the draft, or null if it hasn't moved. */ move: (item: ItemAt, to: number) => number | null;
  copy: (item: ItemAt) => void; remove: (item: ItemAt) => void;
  /** Before which one of these items. Their number: behind the last. null: behind everything that is there now. */ add: (item: DashboardItem, place: { items: Items; index: number } | null) => boolean;
  /** Both for a place on the page as it is drawn. */ onPull: (index: number) => (event: PointerEvent<HTMLElement>) => void; onKey: (index: number) => (event: KeyboardEvent<HTMLElement>) => void;
  /** Once the page is drawn anew, the focus is on the handle of the item that stands there in the draft now. */ focusOn: (index: number) => void;
}
interface Around {
  open: OpenPageDraft; /** By its place in the draft. */ choose: (item: number | null) => void;
  /** What is on the screen, and whether that is what was changed last. */ drawn: PageConfig; isDrawn: boolean; /** For screen readers. */ onSaid: (text: string) => void;
}
/** Moving, resizing, copying and deleting what is on a dashboard, and resizing with the mouse. `useDragging.ts` moves with it. */
export function useArranging({ open, choose, drawn, isDrawn, onSaid }: Around): Arranging {
  const grid = useRef<HTMLDivElement | null>(null);
  const [pulled, setPulled] = useState<(Size & ItemAt) | null>(null);
  const cancelPull = useRef<() => void>(() => {});
  const seen = itemsIn(drawn);
  const latest = useRef(seen);
  latest.current = seen;
  const focusOn = useHandleFocus({ open, grid, seen, isDrawn });
  const items = (): Items => itemsIn(open.draft);
  const placeOf = (item: ItemAt): number | null => again(open.state.get().history, item);
  const nameOf = (index: number): string => { const item = items()[index]; return item?.title.trim() || (item ? ITEM_WORDS[item.kind] : ''); };
  const change = (make: (items: Items) => Items, label: string): void => { open.edit((config) => (config.type === 'dashboard' ? { ...config, items: [...make(config.items)] } : config), label); };
  const moveNow = (from: number, to: number): number | null => {
    const next = Math.min(items().length - 1, Math.max(0, to));
    if (next === from) return null;
    const name = nameOf(from);
    change((all) => moved(all, from, next), t('the move of an item'));
    choose(next);
    onSaid(t('{name}: place {place} of {count}', { name, place: next + 1, count: items().length }));
    return next;
  };
  const resize = (index: number, size: Size): void => {
    const now = items()[index];
    if (!now || (now.width === size.width && now.height === size.height)) return;
    open.edit((config) => withPart(config, index, size), t('the change of the size'));
    onSaid(t('{name}: {width} of {columns} columns, height {height}', { name: nameOf(index), width: size.width, columns: COLUMNS, height: HEIGHT_WORDS[size.height] }));
  };
  const removeNow = (index: number): void => {
    const name = nameOf(index);
    choose(null);
    change((all) => all.toSpliced(index, 1), t('the deleted item'));
    sayWithUndo(t('"{name}" is not on the dashboard any more.', { name }), open, { onUndone: () => { focusOn(index); } });
  };
  // When somebody else changes the page meanwhile, the corner that is held is another one.
  const isOutdated = pulled !== null && !sameContent(pulled.items, seen);
  useEffect(() => { if (isOutdated) cancelPull.current(); }, [isOutdated]);
  useEffect(() => () => { cancelPull.current(); }, []);

  return {
    grid, focusOn,
    move: (item, to) => {
      const from = placeOf(item);
      const place = from === null ? null : placeAgain(open.state.get().history, item.items, item.index, to);
      return from === null || place === null ? null : moveNow(from, place);
    },
    remove: (item) => { const index = placeOf(item); if (index !== null) removeNow(index); },
    sized: (config) => (pulled && !isOutdated ? withPart(config, pulled.index, { width: pulled.width, height: pulled.height }) : config),
    copy: (item) => {
      const index = placeOf(item);
      const one = index === null ? undefined : items()[index];
      if (index === null || !one) return;
      change((all) => all.toSpliced(index + 1, 0, structuredClone(one)), t('the copy of an item'));
      choose(index + 1);
    },
    add: (item, place) => {
      const at = place ? placeAgain(open.state.get().history, place.items, null, place.index) : items().length;
      if (at === null) return false;
      const isFirst = items().length === 0;
      change((all) => all.toSpliced(at, 0, item), t('the new item'));
      choose(at);
      // The tiles of an empty page go away with the button that was pressed.
      if (isFirst) focusOn(at);
      onSaid(t('{name}: place {place} of {count}', { name: nameOf(at), place: at + 1, count: items().length }));
      return true;
    },
    onPull: (index) => (event) => {
      const box = grid.current?.children[index]?.getBoundingClientRect();
      const around = grid.current?.getBoundingClientRect();
      const now = seen[index];
      if (event.button !== 0 || !event.isPrimary || !box || !around || !now || !grid.current) return;
      event.preventDefault();
      cancelPull.current();
      const scale = around.width / grid.current.offsetWidth || 1;
      const gap = Number.parseFloat(getComputedStyle(grid.current).columnGap) * scale;
      const item: ItemAt = { items: seen, index };
      let size: Size = { width: now.width, height: now.height };
      const chooseIt = (): number | null => { const place = placeOf(item); if (place !== null) choose(place); return place; };
      const look = ({ x, y }: { x: number; y: number }): void => {
        const next = { width: widthAt(x, box.left, { width: around.width, gap }), height: !hasRecords(now) ? now.height : heightAt(y - box.top, { height: now.height, pixels: box.height }) };
        if (next.width === size.width && next.height === size.height) return;
        size = next;
        setPulled({ ...item, ...size });
      };
      cancelPull.current = followPointer(event.nativeEvent, event.currentTarget, {
        mustRest: false, onLift: () => {}, onMove: look, onCancel: () => { setPulled(null); }, onTap: () => { chooseIt(); },
        onDrop: (at) => { setPulled(null); if (!sameContent(seen, latest.current)) return; look(at); setPulled(null); const place = chooseIt(); if (place !== null) resize(place, size); },
      });
    },
    onKey: (at) => (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (by === undefined && event.key !== 'Delete') return;
      event.preventDefault();
      // The one that is named on the handle, wherever it stands in the draft.
      const index = placeOf({ items: seen, index: at });
      const now = index === null ? undefined : items()[index];
      if (index === null || !now) return;
      if (by === undefined) { removeNow(index); focusOn(Math.min(index, items().length - 1)); return; }
      if (event.shiftKey) { resize(index, event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? { width: widthIn(now.width + by), height: now.height } : { width: now.width,
        height: !hasRecords(now) ? now.height : heightBeside(now.height, by) }); return; }
      const to = moveNow(index, index + by);
      if (to !== null) focusOn(to);
    },
  };
}
