import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { t } from '@sharetable/shared';
import type { DashboardItem, PageConfig } from '@sharetable/shared';
import { say } from '../../../parts/Toasts.tsx';
import type { OpenPageDraft } from '../draft/OpenPageDraft.ts';
import { withPart } from '../draft/used.ts';
import { COLUMNS, dropPlace, heightAt, heightBeside, moved, placeAfterDrop, widthAt, widthIn } from './arrange.ts';
import { HEIGHT_WORDS, ITEM_WORDS } from './words.ts';

type Items = readonly DashboardItem[];
type Size = Pick<DashboardItem, 'width' | 'height'>;
type Pull = PointerEvent<HTMLElement>;
export interface Arranging {
  grid: RefObject<HTMLDivElement | null>; /** Where what is dragged would go, between the items. */ drop: number | null;
  /** With the size to which something is being pulled at the moment. */ sized: (config: PageConfig) => PageConfig;
  move: (from: number, to: number) => void; copy: (index: number) => void; remove: (index: number) => void; add: (item: DashboardItem) => void;
  onGrab: (index: number) => (event: Pull) => void; onPull: (index: number) => (event: Pull) => void; onKey: (index: number) => (event: KeyboardEvent<HTMLElement>) => void;
}
/** Moving, resizing, copying and deleting what is on a dashboard, by mouse and by keyboard. `isDrawn`: what is on the screen is what was changed last. */
export function useArranging({ open, choose, isDrawn, onSaid }: { open: OpenPageDraft; choose: (item: number | null) => void; isDrawn: boolean;
  /** For screen readers. */ onSaid: (text: string) => void }): Arranging {
  const grid = useRef<HTMLDivElement | null>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const [pulled, setPulled] = useState<(Size & { index: number }) | null>(null);
  /** Where the item stands that is being moved with the keyboard. The handle with the focus is still at its old place until the page is drawn anew. */
  const following = useRef<{ from: number; to: number } | null>(null);
  const items = (): Items => (open.draft.type === 'dashboard' ? open.draft.items : []);
  const nameOf = (index: number): string => { const item = items()[index]; return item?.title.trim() || (item ? ITEM_WORDS[item.kind] : ''); };
  const change = (make: (items: Items) => Items, label: string): void => { open.edit((config) => (config.type === 'dashboard' ? { ...config, items: [...make(config.items)] } : config), label); };
  const move = (from: number, to: number): void => {
    const next = Math.min(items().length - 1, Math.max(0, to));
    if (next === from) return;
    const name = nameOf(from);
    change((all) => moved(all, from, next), t('the move of an item'));
    choose(next);
    onSaid(t('{name}: place {place} of {count}', { name, place: next + 1, count: items().length }));
  };
  const resize = (index: number, size: Size): void => {
    const now = items()[index];
    if (!now || (now.width === size.width && now.height === size.height)) return;
    open.edit((config) => withPart(config, index, size), t('the change of the size'));
    onSaid(t('{name}: {width} of {columns} columns, height {height}', { name: nameOf(index), width: size.width, columns: COLUMNS, height: HEIGHT_WORDS[size.height] }));
  };
  const remove = (index: number): void => {
    const name = nameOf(index);
    choose(null);
    change((all) => all.toSpliced(index, 1), t('the deleted item'));
    say(t('"{name}" is not on the dashboard any more.', { name }), { action: { label: t('Undo'), run: () => { open.undo(); } } });
  };
  // The focus goes along with what was moved.
  useEffect(() => {
    const index = following.current?.to;
    if (index === undefined || !isDrawn) return;
    following.current = null;
    grid.current?.querySelector<HTMLElement>(`[data-handle="${index}"]`)?.focus();
  }, [isDrawn, open.draft]); // eslint-disable-line react-hooks/exhaustive-deps

  const follow = (event: Pull, onMove: (event: globalThis.PointerEvent) => void, onEnd: (isDone: boolean) => void): void => {
    const target = event.currentTarget;
    event.preventDefault();
    target.setPointerCapture(event.pointerId);
    const stop = new AbortController();
    const end = (isDone: boolean): void => { stop.abort(); onEnd(isDone); };
    target.addEventListener('pointermove', onMove, { signal: stop.signal });
    target.addEventListener('pointerup', () => { end(true); }, { signal: stop.signal });
    target.addEventListener('pointercancel', () => { end(false); }, { signal: stop.signal });
    addEventListener('keydown', (key) => { if (key.key === 'Escape') { key.preventDefault(); end(false); } }, { signal: stop.signal, capture: true });
  };
  const boxes = (): DOMRect[] => [...grid.current?.children ?? []].map((child) => child.getBoundingClientRect());
  return {
    grid, drop, move, remove,
    sized: (config) => (pulled ? withPart(config, pulled.index, { width: pulled.width, height: pulled.height }) : config),
    copy: (index) => { change((all) => { const one = all[index]; return one ? all.toSpliced(index + 1, 0, structuredClone(one)) : all; }, t('the copy of an item')); choose(index + 1); },
    add: (item) => { change((all) => [...all, item], t('the new item')); choose(items().length - 1); },
    onGrab: (index) => (event) => {
      if (event.button !== 0) return;
      event.currentTarget.focus();
      let place: number | null = null;
      const [x, y] = [event.clientX, event.clientY];
      follow(event, (now) => {
        // A click with a shaking hand moves nothing.
        if (place === null && Math.hypot(now.clientX - x, now.clientY - y) < 6) return;
        place = dropPlace(boxes(), now.clientX, now.clientY);
        setDrop(placeAfterDrop(index, place) === index ? null : place);
      }, (isDone) => { setDrop(null); if (!isDone) return; if (place === null) choose(index); else move(index, placeAfterDrop(index, place)); });
    },
    onPull: (index) => (event) => {
      const box = grid.current?.children[index]?.getBoundingClientRect();
      const around = grid.current?.getBoundingClientRect();
      const now = items()[index];
      if (event.button !== 0 || !box || !around || !now || !grid.current) return;
      const scale = around.width / grid.current.offsetWidth || 1;
      const gap = Number.parseFloat(getComputedStyle(grid.current).columnGap) * scale;
      let size: Size = { width: now.width, height: now.height };
      follow(event, ({ clientX, clientY }) => {
        size = { width: widthAt(clientX, box.left, { width: around.width, gap }), height: now.kind === 'text' ? now.height : heightAt(clientY - box.top, { height: now.height, pixels: box.height }) };
        setPulled({ index, ...size });
      }, (isDone) => { setPulled(null); if (isDone) { choose(index); resize(index, size); } });
    },
    onKey: (at) => (event) => {
      const index = following.current?.from === at ? following.current.to : at;
      const now = items()[index];
      if (!now || event.ctrlKey || event.metaKey || event.altKey) return;
      const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (event.key === 'Delete') { event.preventDefault(); remove(index); return; }
      if (by === undefined) return;
      event.preventDefault();
      if (event.shiftKey) { resize(index, event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? { width: widthIn(now.width + by), height: now.height } : { width: now.width,
        height: now.kind === 'text' ? now.height : heightBeside(now.height, by) }); return; }
      const to = Math.min(items().length - 1, Math.max(0, index + by));
      if (to === index) return;
      following.current = { from: at, to };
      move(index, to);
    },
  };
}
