import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, Ref } from 'react';
import { names } from '../../look/names.ts';
import type { Known } from '../../table/TableData.ts';
import { Card, cardAt } from './Card.tsx';
import type { CardLook } from './Card.tsx';
import { useRows } from './useRows.ts';
import styles from './CardList.module.css';

/** The records of a list, wherever they come from. */
export interface Cards { /** Another one: the records stand elsewhere. */ order: unknown; count: number; at(index: number): Known | null | undefined; indexOf(id: string): number | null }
export interface CardListHandle { /** Puts the focus on a card, wherever it is. */ go(index: number): void; firstShown(): number }
interface Props {
  label: string; cards: Cards; look: CardLook; ref?: Ref<CardListHandle>;
  /** The record that has or had the focus. */ active: string | null; onActive: (id: string) => void;
  /** Records with a value that isn't saved yet. */ pending: ReadonlySet<string>; /** Record that is on its way to another place. */ leaving?: string | null;
  /** The cards that are drawn, the last one not included. */ onSeen?: (from: number, to: number) => void;
  /** Where it was scrolled to when it was shown before. */ top?: number; onScroll?: (top: number) => void;
}
const CARD = 72;
const LINE = 26;
/** Cards below each other, of which only those near the visible part are drawn. Arrow keys go from one to the next. */
export function CardList({ label, cards, look, ref, active, onActive, pending, leaving = null, onSeen, top = 0, onScroll }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [, draw] = useState(0);
  const { count, at, order } = cards;
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = top; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const estimate = CARD + Math.min(6, look.fields.length) * LINE + (look.coverFieldId ? 60 : 0);
  const { tops, first, last, isRushing, reveal, firstShown } = useRows(scroller, list, {
    order, count, idAt: (index) => { const record = at(index); return record && record.id; }, indexOf: cards.indexOf,
  }, estimate);

  /** A card that shall get the focus: first its place, and its record once it is loaded. */
  const wish = useRef<{ index: number } | { id: string } | null>(null);
  const go = (index: number): void => {
    if (count === 0) return;
    const wanted = Math.max(0, Math.min(count - 1, index));
    wish.current = { index: wanted };
    reveal(wanted);
    draw((before) => before + 1);
  };
  useImperativeHandle(ref, () => ({ go, firstShown }));
  useEffect(() => { if (!isRushing) onSeen?.(first, last + 1); }, [first, last, order, isRushing]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeIndex = active === null ? null : cards.indexOf(active);
  const drawn = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  // The one with the focus is always there, otherwise scrolling would take the focus away.
  for (const index of [activeIndex, wish.current && 'index' in wish.current ? wish.current.index : null]) if (index !== null && index < count && !drawn.includes(index)) drawn.push(index);
  const firstLoaded = drawn.find((index) => at(index) && tops.topOf(index) + tops.heightOf(index) > (scroller.current?.scrollTop ?? 0));
  const stop = activeIndex ?? firstLoaded;
  const buttonOf = (id: string) => list.current?.querySelector<HTMLElement>(`[data-record="${CSS.escape(id)}"] [data-open]`);
  const hadFocus = list.current !== null && list.current.contains(document.activeElement);
  useLayoutEffect(() => {
    if (wish.current && 'index' in wish.current) {
      const record = at(wish.current.index);
      if (record === undefined) return;
      reveal(wish.current.index);
      wish.current = record && { id: record.id };
      if (record && record.id !== active) { onActive(record.id); return; }
    }
    if (wish.current && 'id' in wish.current && wish.current.id === active) { buttonOf(active)?.focus({ preventScroll: true }); wish.current = null; }
    // A new order moves elements, and the browser takes the focus away from them.
    if (hadFocus && document.activeElement === document.body) { const id = stop === undefined ? null : at(stop)?.id; if (id) buttonOf(id)?.focus({ preventScroll: true }); }
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    const card = cardAt(event.target);
    const now = card && cards.indexOf(card.id);
    if (now === null || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const page = Math.max(1, last - first - 4);
    const to = { ArrowDown: now + 1, ArrowUp: now - 1, Home: 0, End: count - 1, PageDown: now + page, PageUp: now - page }[event.key];
    if (to === undefined) return;
    event.preventDefault(); event.stopPropagation();
    go(to);
  };
  return (
    <div ref={scroller} className={styles['scroller']} data-cards="" onScroll={onScroll && ((event) => { onScroll(event.currentTarget.scrollTop); })}>
      <ul ref={list} aria-label={label} className={styles['list']} style={{ height: tops.height }} onKeyDown={onKeyDown}
        onFocus={(event) => { const card = cardAt(event.target); if (card && card.id !== active) onActive(card.id); }}>
        {drawn.map((index) => {
          const record = isRushing && index !== activeIndex ? undefined : at(index);
          return (
            <li key={record?.id ?? index} data-index={index} data-blank={record === undefined ? '' : undefined} aria-setsize={count} aria-posinset={index + 1}
              className={names(styles['row'], index === activeIndex && styles['active'])} style={{ top: tops.topOf(index), ...(record === undefined ? { height: tops.heightOf(index) } : {}) }}>
              <Card record={record} look={look} isStop={index === stop} isPending={record ? pending.has(record.id) : false} isFaded={record ? record.id === leaving : false} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
