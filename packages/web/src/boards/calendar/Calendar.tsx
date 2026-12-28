import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { locale, t, tCount } from '@sharetable/shared';
import type { Id, ViewConfig } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import { useStore } from '../../state/store.ts';
import { useAdder } from '../../table/adder.ts';
import { Card, cardAt } from '../cards/Card.tsx';
import type { CardLook } from '../cards/Card.tsx';
import { cardFields, namerOf } from '../cards/cardFields.ts';
import { barTexts } from '../dates/barLook.ts';
import { dateItems } from '../dates/dateItems.ts';
import { dateKey } from '../dates/dateKeys.ts';
import { dateOf, firstWeekday } from '../dates/days.ts';
import type { Day } from '../dates/days.ts';
import { dayName, rangeName } from '../dates/names.ts';
import { rangeOf } from '../dates/range.ts';
import { datedBy, valueOn } from '../dates/spans.ts';
import type { Dated } from '../dates/spans.ts';
import { Undated, useUndated } from '../dates/Undated.tsx';
import { useDateDrag } from '../dates/useDateDrag.ts';
import { MOST_SHOWN, useDates } from '../dates/useDates.ts';
import type { DatedItem } from '../dates/useDates.ts';
import { useToday } from '../dates/useToday.ts';
import { RecordMenu, menuAt } from '../RecordMenu.tsx';
import type { MenuAt } from '../RecordMenu.tsx';
import { useBoard } from '../useBoard.ts';
import type { BoardProps } from '../useBoard.ts';
import type { Point } from '../useDrag.ts';
import { useRemembered } from '../useRemembered.ts';
import { DayDialog } from './DayDialog.tsx';
import { dayAfter, pageOf, turned } from './pages.ts';
import { LANE, TOP, WeekRow } from './WeekRow.tsx';
import type { RowLook } from './WeekRow.tsx';
import { layWeek } from './weeks.ts';
import { useSeen } from '../useSeen.ts';
import styles from './Calendar.module.css';

type Config = Extract<ViewConfig, { type: 'calendar' }>;
/** Below this a week shows no bars any more, so the month scrolls instead. */ const LEAST_ROW = TOP + 2 * LANE + 4;

/** The day if it is one of this week, so that the other weeks needn't be drawn again. */
const inWeek = (first: Day, day: Day | null): Day | null => (day !== null && day >= first && day <= first + 6 ? day : null);

/** Weeks with a bar for each record, from its first to its last day. */
export default function Calendar(props: BoardProps<Config>) {
  const { base, table, view, open, config, search, onOpen } = props;
  const { data } = open;
  const { actions, news } = useBoard(props);
  const [scale, setScale] = useRemembered(view.id, 'calendar', ['month', 'week']);
  const [hasSide, setHasSide] = useState(false);
  const dated = useMemo(() => datedBy(config, table.fields, base) as Dated, [config, table, base]);
  const today = useToday(dated.start.timeZone);
  const [day, setDay] = useState(today);
  const firstDay = useMemo(() => firstWeekday(locale()), []);
  const { first, last } = pageOf(day, scale, firstDay);
  useLayoutEffect(() => { data.narrow(rangeOf(dated, first, last)); data.wantEach(({ count }) => [[0, Math.min(count, MOST_SHOWN)]], 0); }, [data, dated, first, last]);

  const nameOf = useMemo(() => namerOf(table, base), [table, base]);
  const dates = useDates(open, dated, actions, nameOf);
  const { items, can, waiting, preview } = dates;
  const undated = useUndated({ base, table, view, config, search, dated });
  const canAdd = table.permissions.includes('record.create') && can.move;
  const cardLook = useMemo((): CardLook => ({ fields: cardFields(table, base, config), nameOf, color: config.color, coverFieldId: null, keys: 'Enter' }), [table, base, config, nameOf]);
  const look = useMemo((): RowLook => ({ textOf: barTexts(table, base, config, dated), can, today, canAdd }), [table, base, config, dated, can, today, canAdd]);

  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const viewport = useSeen(scroller);
  const [room, setRoom] = useState(600);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const measure = (): void => { setRoom(element.clientHeight - (element.querySelector('thead')?.offsetHeight ?? 0)); };
    measure();
    const sized = new ResizeObserver(measure);
    sized.observe(element);
    return () => { sized.disconnect(); };
  }, []);
  /** Moved a moment ago, so it stays in front and keeps the focus. */ const [front, setFront] = useState<string | null>(null);
  const weekCount = (last - first + 1) / 7;
  const rowHeight = Math.max(LEAST_ROW, Math.floor(room / weekCount));
  const rows = scale === 'week' ? Infinity : Math.floor((rowHeight - TOP) / LANE);
  const weeks = useMemo(() => Array.from({ length: weekCount }, (_, index) => layWeek(items, first + 7 * index, rows, preview?.id ?? front)), [items, first, weekCount, rows, preview?.id, front]);
  const barsOf = (which: Day) => {
    const [week, column] = [weeks[Math.floor((which - first) / 7)], (which - first) % 7];
    return (week?.bars ?? []).filter(({ from, to }) => from <= column && to >= column).toSorted((a, b) => a.lane - b.lane);
  };

  const dayAt = ({ x, y }: Point): Day | null => {
    const box = scroller.current?.querySelector('tbody')?.getBoundingClientRect();
    const seen = scroller.current?.getBoundingClientRect();
    if (!box || !seen || x < box.left || x >= box.right || y < Math.max(box.top, seen.top) || y >= Math.min(box.bottom, seen.bottom)) return null;
    return first + Math.min(6, Math.floor((x - box.left) / (box.width / 7))) + 7 * Math.min(weekCount - 1, Math.floor((y - box.top) / (box.height / weekCount)));
  };
  const { drag, held, isDragging, ghost } = useDateDrag(frame, { dates, dated, data, undated: undated?.data ?? null, dayAt, onDropped: setFront, scrollers: () => [scroller.current] });

  /** What gets the focus once it is drawn. */
  const wish = useRef<{ day: Day } | { bar: string } | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (!wish.current || !scroller.current) return;
    const what = 'day' in wish.current ? `[data-day="${wish.current.day}"] [data-number]` : `[data-record="${CSS.escape(wish.current.bar)}"] [data-open]`;
    const found = scroller.current.querySelector<HTMLElement>(what);
    if (!found) return;
    wish.current = null;
    found.focus({ preventScroll: true });
    found.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  const goTo = (next: Day, isFocus: boolean): void => { setDay(next); setStop(null); setFront(null); if (isFocus) wish.current = { day: next }; };
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [shownDay, setShownDay] = useState<Day | null>(null);
  const change = (item: DatedItem, what: 'move' | 'end', days: number): void => {
    const placed = dates.changed(item, what, days);
    if (!placed) { actions.announce(can[what] ? t('The end can\'t be before the start') : t('You may not change these dates')); return; }
    setFront(item.id); setStop(item.id); wish.current = { bar: item.id };
    if (what === 'move') setDay(item.span.first + days);
    void dates.place(item.record, placed);
  };
  const add = (on: Day): void => { void actions.add([{ fieldId: dated.start.field.id, value: valueOn(on, dated.start) }]); };
  useAdder(data, canAdd ? () => { add(day); } : null);

  const onKeyDown = (event: KeyboardEvent): void => {
    actions.onKeyDown(event);
    const target = event.target as Element;
    const [bar, cell] = [target.closest<HTMLElement>('[data-record]'), target.closest<HTMLElement>('[data-day]')];
    if (event.defaultPrevented || !cell) return;
    const item = bar && items.find(({ id }) => id === bar.dataset['record']);
    const dateChange = dateKey(event);
    if (item && dateChange) { event.preventDefault(); change(item, dateChange.what, dateChange.days); return; }
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (item && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const all = barsOf(day);
      const next = all[all.findIndex((one) => one.item.id === item.id) + (event.key === 'ArrowDown' ? 1 : -1)];
      if (next) { setStop(next.item.id); wish.current = { bar: next.item.id }; } else if (event.key === 'ArrowUp') goTo(day, true);
      return;
    }
    const next = event.key === 'Escape' && item ? day : dayAfter(event.key, day, firstDay);
    if (next !== null) { event.preventDefault(); goTo(next, true); } else if (event.key.toLowerCase() === 'n' && canAdd) { event.preventDefault(); add(day); }
  };
  const onClick = (event: MouseEvent): void => {
    const target = event.target as Element;
    const [card, cell] = [cardAt(target), target.closest<HTMLElement>('[data-day]')];
    if (card?.wants === 'open') onOpen(card.id as Id<'record'>);
    if (card?.wants === 'menu') setMenu({ anchor: target.closest('[data-menu]') ?? card.element, id: card.id });
    if (card || !cell) return;
    const on = Number(cell.dataset['day']);
    setDay(on);
    if (target.closest('[data-number], [data-more]')) setShownDay(on); else if (canAdd) add(on);
  };
  const firstBar = barsOf(day)[0]?.item.id ?? null;
  const tabStop = stop !== null && barsOf(day).some(({ item }) => item.id === stop) ? stop : firstBar;
  const cut = t('Only the first {shown} of {total} records are shown. Filter the view to see the others.', { shown: MOST_SHOWN, total: dates.total });
  const title = scale === 'month' ? dayName(day, 'month') : rangeName(first, last);
  const height = scale === 'week' ? Math.max(room, TOP + (weeks[0]?.lanes ?? 0) * LANE + LANE) : rowHeight;
  return (
    <>
      <div ref={frame} className={names(styles['frame'], isDragging && styles['dragging'])} {...drag} onKeyDown={onKeyDown} onClick={onClick}
        onContextMenu={(event) => { const at = menuAt(event); if (at) setMenu(at); }}>
        <div className={styles['main']}>
          <div className={styles['tools']}>
            <Button onClick={() => { goTo(today, false); }}>{t('Today')}</Button>
            <IconButton icon="left" label={scale === 'month' ? t('Previous month') : t('Previous week')} onClick={() => { goTo(turned(day, scale, -1), false); }} />
            <IconButton icon="right" label={scale === 'month' ? t('Next month') : t('Next week')} onClick={() => { goTo(turned(day, scale, 1), false); }} />
            <h2 aria-live="polite">{title}</h2>
            <span className={styles['state']}>{dates.isOpening ? t('Loading…') : dates.isCut ? cut : ''}</span>
            {undated && <Button look="quiet" icon="calendar" aria-expanded={hasSide} onClick={() => { setHasSide(!hasSide); }}>{tCount(undated.count, '{count} without a date', '{count} without a date')}</Button>}
            <Select label={t('Show')} value={scale} options={[['month', t('Month')], ['week', t('Week')]]} onChange={setScale} />
          </div>
          <div ref={scroller} className={styles['scroller']}>
            <table role="grid" aria-label={`${view.name}, ${title}`}>
              <thead>
                <tr>{[0, 1, 2, 3, 4, 5, 6].map((column) => <th key={column} scope="col"><abbr title={dayName(first + column, 'weekdayWhole')}>{dayName(first + column, 'weekday')}</abbr></th>)}</tr>
              </thead>
              <tbody>
                {weeks.map((week) => (
                  <WeekRow key={week.first} week={week} look={look} month={scale === 'month' ? dateOf(day).month : null} active={inWeek(week.first, day)} waiting={waiting} height={height}
                    stop={tabStop !== null && week.bars.some(({ item }) => item.id === tabStop) ? tabStop : null}
                    held={isDragging ? preview?.id ?? null : null} over={inWeek(week.first, held?.over ?? null)}
                    {...(scale === 'week' ? { from: Math.floor((viewport.top - 300) / LANE), to: Math.ceil((viewport.top + viewport.height + 300) / LANE) } : {})} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {hasSide && undated && <Undated undated={undated} look={cardLook} canPlace={can.move} pending={waiting} leaving={held?.record.id ?? null} onClose={() => { setHasSide(false); }} />}
      </div>
      {held && <div ref={ghost} className={styles['ghost']} aria-hidden="true"><Card record={held.record} look={cardLook} /></div>}
      {shownDay !== null && <DayDialog day={shownDay} items={items} look={cardLook} pending={waiting} onOpen={(id) => { onOpen(id as Id<'record'>); }}
        onMenu={(id, anchor) => { setMenu({ id, anchor }); }} onAdd={canAdd ? () => { add(shownDay); } : null} onClose={() => { setShownDay(null); }} />}
      {menu && (
        <RecordMenu at={menu} base={base} table={table} actions={actions} onOpen={onOpen} onClose={() => { setMenu(null); }}>
          {menuItems(menu.id)}
        </RecordMenu>
      )}
      <p role="status" className="unseen">{news}</p>
    </>
  );
  function menuItems(id: string) {
    const item = items.find((one) => one.id === id);
    const free = undated?.data.record(id);
    if (item) return dateItems(can, (what, days) => { change(item, what, days); });
    const put = (): void => { if (!free) return; setFront(id); void dates.place(free, { start: valueOn(day, dated.start) }); };
    return free && can.move ? [{ label: t('Put on {day}', { day: dayName(day, 'short') }), icon: 'calendar' as const, onSelect: put }] : [];
  }
}
