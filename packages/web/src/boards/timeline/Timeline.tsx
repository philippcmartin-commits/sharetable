import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { locale, t, tCount } from '@sharetable/shared';
import type { Id, ViewConfig } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import { useStore } from '../../state/store.ts';
import { useAdder } from '../../table/adder.ts';
import type { Stretch } from '../../table/stretches.ts';
import { Card, cardAt } from '../cards/Card.tsx';
import type { CardLook } from '../cards/Card.tsx';
import { cardFields, namerOf } from '../cards/cardFields.ts';
import { barTexts } from '../dates/barLook.ts';
import { dateKey } from '../dates/dateKeys.ts';
import { dateItems } from '../dates/dateItems.ts';
import { firstWeekday } from '../dates/days.ts';
import type { Day } from '../dates/days.ts';
import { dayName, rangeName } from '../dates/names.ts';
import { rangeOf } from '../dates/range.ts';
import { datedBy, valueOn } from '../dates/spans.ts';
import type { Dated } from '../dates/spans.ts';
import { Undated, useUndated } from '../dates/Undated.tsx';
import { useDateDrag } from '../dates/useDateDrag.ts';
import { MOST_SHOWN, inOrder, useDates } from '../dates/useDates.ts';
import type { DatedItem } from '../dates/useDates.ts';
import { useToday } from '../dates/useToday.ts';
import { RecordMenu, menuAt } from '../RecordMenu.tsx';
import type { MenuAt } from '../RecordMenu.tsx';
import { useBoard } from '../useBoard.ts';
import type { BoardProps } from '../useBoard.ts';
import type { Point } from '../useDrag.ts';
import { useRemembered } from '../useRemembered.ts';
import { partsOf } from './groups.ts';
import { LANE, layGroups } from './lanes.ts';
import type { Laid } from './lanes.ts';
import { DAY_WIDTH, ticksOf } from './scales.ts';
import { TimeHead } from './TimeHead.tsx';
import { Area, GroupNames } from './TimeRows.tsx';
import { useTimeAxis } from './useTimeAxis.ts';
import { useSeen } from '../useSeen.ts';
import styles from './Timeline.module.css';

type Config = Extract<ViewConfig, { type: 'timeline' }>;
/** The two lines of the head, the same as in Timeline.module.css. */ const HEAD = 48;
/** Rows drawn above and below the visible ones, in pixels. */ const OVERSCAN = 300;
/** Without groups the rows follow the visible days, once the scrolling has come to rest. */ const REST_MS = 150;

/** Bars from start to end along the time, in one row for each group or for each record. */
export default function Timeline(props: BoardProps<Config>) {
  const { base, table, view, open, config, search, onOpen } = props;
  const { data } = open;
  const { head, opened } = useStore(data.state);
  const { actions, news } = useBoard(props);
  const [scale, setScale] = useRemembered(view.id, 'timeline', ['week', 'day', 'month', 'quarter']);
  const [hasSide, setHasSide] = useState(false);
  const dated = useMemo(() => datedBy(config, table.fields, base) as Dated, [config, table, base]);
  const today = useToday(dated.start.timeZone);
  const firstDay = useMemo(() => firstWeekday(locale()), []);
  const [frame, scroller, column] = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const axis = useTimeAxis(scroller, column, DAY_WIDTH[scale], today);
  const { origin, width, room, edge, first, last } = axis;
  const viewport = useSeen(scroller);
  const hasGroups = config.group.some(({ fieldId }) => table.fields.some(({ id }) => id === fieldId));

  const count = head?.count ?? 0;
  const [firstRow, lastRow] = [Math.max(0, Math.floor((viewport.top - OVERSCAN) / LANE)), Math.min(count, Math.ceil((viewport.top + viewport.height + OVERSCAN) / LANE))];
  const part = useMemo((): Stretch | undefined => (hasGroups ? undefined : [firstRow, lastRow]), [hasGroups, firstRow, lastRow]);
  useEffect(() => { if (part) data.want(part[0], Math.max(part[1], part[0] + 40)); else data.wantEach((one) => [[0, Math.min(one.count, MOST_SHOWN)]], 0); }, [data, part]);

  const nameOf = useMemo(() => namerOf(table, base), [table, base]);
  const dates = useDates(open, dated, actions, nameOf, part);
  const { items, can, waiting, preview } = dates;
  const undated = useUndated({ base, table, view, config, search, dated });
  const cardLook = useMemo((): CardLook => ({ fields: cardFields(table, base, config), nameOf, color: config.color, coverFieldId: null, keys: 'Enter' }), [table, base, config, nameOf]);
  const textOf = useMemo(() => barTexts(table, base, config, dated), [table, base, config, dated]);
  const groups = head?.groups ?? null;
  // While time goes by a group only grows. It shrinks when the scrolling has come to rest, so that nothing jumps under one's eyes.
  const step = Math.ceil(room / width / 4) + 1;
  const [seenFrom, seenTo] = [Math.floor(first / step) * step, Math.ceil(last / step) * step];
  const [rest, setRest] = useState<readonly [Day, Day]>([seenFrom, seenTo]);
  useEffect(() => { const timer = setTimeout(() => { setRest([seenFrom, seenTo]); }, 2 * REST_MS); return () => { clearTimeout(timer); }; }, [seenFrom, seenTo]);
  const [from, to] = [Math.min(rest[0], seenFrom), Math.max(rest[1], seenTo)];
  const laid = useMemo(() => {
    if (!hasGroups) return { rows: [], bars: items.map((item): Laid<DatedItem> => ({ item, top: item.place * LANE })).sort((a, b) => a.top - b.top), height: count * LANE };
    return layGroups(partsOf(groups ?? [], config.group, table, base), items.toSorted((a, b) => a.place - b.place), inOrder, [from, to]);
  }, [hasGroups, items, count, groups, config.group, table, base, from, to]);

  const dayAt = ({ x, y }: Point): Day | null => {
    const box = scroller.current?.getBoundingClientRect();
    if (!box || x < box.left || x > box.right || y < box.top + HEAD || y > box.bottom) return null;
    return Math.floor(axis.dayAtX(Math.max(0, x - box.left - (column.current?.offsetWidth ?? 0))));
  };
  const [active, setActive] = useState<string | null>(null);
  const { drag, held, isDragging, ghost } = useDateDrag(frame, { dates, dated, data, undated: undated?.data ?? null, dayAt, onDropped: setActive, scrollers: () => [scroller.current] });

  // What is loaded: with groups a screen more on both sides, without them exactly the visible days, so that each row has something to see.
  const hasRange = useRef(false);
  const screen = Math.ceil(room / width) + 1;
  const chunk = Math.floor(first / screen);
  const visibleKey = hasGroups ? `${chunk} ${screen}` : `${first} ${last}`;
  useLayoutEffect(() => {
    if (room === 0 || isDragging) return undefined;
    const narrow = (): void => {
      hasRange.current = true;
      const from = Math.floor(axis.leftDay());
      data.narrow(hasGroups ? rangeOf(dated, (chunk - 1) * screen, (chunk + 3) * screen - 1) : rangeOf(dated, from, Math.floor(axis.leftDay() + room / width)));
    };
    if (hasGroups || !hasRange.current) { narrow(); return undefined; }
    const timer = setTimeout(narrow, REST_MS);
    return () => { clearTimeout(timer); };
  }, [data, dated, hasGroups, visibleKey, room === 0, isDragging]); // eslint-disable-line react-hooks/exhaustive-deps

  // Rows come and go above the visible ones as time goes by. What one looks at stays where it is.
  const anchor = useRef<{ id: string; offset: number } | null>(null);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || hasGroups) return;
    const place = anchor.current && data.placeOf(anchor.current.id);
    if (anchor.current && place !== null) element.scrollTop = place * LANE + anchor.current.offset;
  }, [opened]); // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = (): void => {
    if (hasGroups) return;
    const top = scroller.current?.scrollTop ?? 0;
    const id = top > 0 ? data.at(Math.floor(top / LANE))?.id : undefined;
    anchor.current = id ? { id, offset: top % LANE } : null;
  };

  /** What gets the focus once it is there: a record, or a row of which the record isn't loaded yet. */
  const wish = useRef<{ id: string } | { place: number } | null>(null);
  const [, draw] = useState(0);
  const elementOf = (id: string) => scroller.current?.querySelector<HTMLElement>(`[data-area] [data-record="${CSS.escape(id)}"] [data-open]`);
  const reveal = (top: number): void => {
    const element = scroller.current;
    if (!element) return;
    if (top < element.scrollTop) element.scrollTop = top; else if (top + LANE + HEAD > element.scrollTop + element.clientHeight) element.scrollTop = top + LANE + HEAD - element.clientHeight + LANE;
  };
  const isNear = (top: number, height: number): boolean => top + height > viewport.top - OVERSCAN && top < viewport.top + viewport.height + OVERSCAN;
  const drawn = laid.bars.filter(({ item, top }) => item.id === active || (isNear(top, LANE) && item.span.first <= last && item.span.last >= first));
  const stop = drawn.some(({ item }) => item.id === active) ? active : drawn.find(({ top }) => top >= viewport.top)?.item.id ?? drawn[0]?.item.id ?? null;
  const hadFocus = scroller.current !== null && scroller.current.querySelector('[data-area]')?.contains(document.activeElement);
  useLayoutEffect(() => {
    const now = wish.current;
    const found = now && laid.bars.find(({ item }) => ('id' in now ? item.id === now.id : item.place === now.place));
    if (found) {
      if (found.item.id !== active) { setActive(found.item.id); return; }
      wish.current = null;
      reveal(found.top);
      const { first: from, last: to } = found.item.span;
      const [left, right] = [axis.leftDay(), axis.leftDay() + room / width];
      if (to < left + 1 || from > right - 1) axis.put(from - room / width / 4, width);
      elementOf(found.item.id)?.focus({ preventScroll: true });
    } else if (hadFocus && document.activeElement === document.body && stop !== null) elementOf(stop)?.focus({ preventScroll: true });
  });
  const goTo = (next: NonNullable<typeof wish.current>): void => { wish.current = next; if ('place' in next) reveal(next.place * LANE); draw((before) => before + 1); };
  const change = (item: DatedItem, what: 'move' | 'end', days: number): void => {
    const placed = dates.changed(item, what, days);
    if (!placed) { actions.announce(can[what] ? t('The end can\'t be before the start') : t('You may not change these dates')); return; }
    void dates.place(item.record, placed);
    goTo({ id: item.id });
  };
  const turn = (by: 1 | -1): void => { scroller.current?.scrollBy({ left: by * room * 0.8 }); };
  const toToday = (): void => { axis.put(today - room / width / 3, width); };

  const onKeyDown = (event: KeyboardEvent): void => {
    actions.onKeyDown(event);
    const id = (event.target as Element).closest<HTMLElement>('[data-area] [data-record]')?.dataset['record'];
    const at = laid.bars.findIndex(({ item }) => item.id === id);
    const item = laid.bars[at]?.item;
    if (event.defaultPrevented || !item) return;
    const dateChange = dateKey(event);
    if (dateChange) { event.preventDefault(); change(item, dateChange.what, dateChange.days); return; }
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (by !== undefined) {
      event.preventDefault();
      const next = laid.bars[at + by]?.item;
      if (hasGroups) { if (next) goTo({ id: next.id }); } else if (item.place + by >= 0 && item.place + by < count) goTo({ place: item.place + by });
      return;
    }
    const jump = { PageDown: () => { turn(1); }, PageUp: () => { turn(-1); }, Home: toToday }[event.key];
    if (jump) { event.preventDefault(); jump(); }
  };
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const onClick = (event: MouseEvent): void => {
    const card = cardAt(event.target);
    if (card?.wants === 'open') { setActive(card.id); onOpen(card.id as Id<'record'>); }
    if (card?.wants === 'menu') setMenu({ anchor: (event.target as Element).closest('[data-menu]') ?? card.element, id: card.id });
  };
  const { upper, lower } = useMemo(() => ticksOf(scale, first, last, firstDay), [scale, first, last, firstDay]);
  const middle = Math.floor(axis.leftDay() + room / width / 2);
  const menuItem = menu && items.find(({ id }) => id === menu.id);
  const isTooMany = hasGroups && head !== null && groups === null;
  const shownRows = laid.rows.filter(({ top, height }) => isNear(top, height));
  const newDay = today >= first && today <= last ? today : middle;
  const canAdd = table.permissions.includes('record.create') && can.move;
  const add = (): void => { void actions.add([{ fieldId: dated.start.field.id, value: valueOn(newDay, dated.start) }]); };
  useAdder(data, canAdd ? add : null);
  const { hasBar } = useStore(data.adder);
  const hint = isTooMany ? t('There are too many groups. Group by another field, or filter the view.')
    : dates.isCut ? tCount(dates.total - MOST_SHOWN, '{count} record of these days is not shown. Filter the view, or choose a smaller scale.', '{count} records of these days are not shown. Filter the view, or choose a smaller scale.')
      : head && count === 0 && !dates.isOpening ? t('No records in these days.') : '';
  return (
    <>
      <div ref={frame} className={names(styles['frame'], isDragging && styles['dragging'])} {...drag} onKeyDown={onKeyDown} onClick={onClick}
        onContextMenu={(event) => { const at = menuAt(event); if (at) setMenu(at); }}>
        <div className={styles['main']}>
          <div className={styles['tools']}>
            <Button onClick={toToday}>{t('Today')}</Button>
            <IconButton icon="left" label={t('Earlier')} onClick={() => { turn(-1); }} /><IconButton icon="right" label={t('Later')} onClick={() => { turn(1); }} />
            <h2>{room > 0 && rangeName(Math.ceil(axis.leftDay()), Math.floor(axis.leftDay() + room / width))}</h2>
            <span role="status" className={styles['state']}>{hint}</span>
            {canAdd && !hasBar && <Button look="quiet" icon="plus" onClick={add}>{t('New record')}</Button>}
            {undated && <Button look="quiet" icon="calendar" aria-expanded={hasSide} onClick={() => { setHasSide(!hasSide); }}>{tCount(undated.count, '{count} without a date', '{count} without a date')}</Button>}
            <Select label={t('Scale')} value={scale} options={[['day', t('Days')], ['week', t('Weeks')], ['month', t('Months')], ['quarter', t('Quarters')]]} onChange={setScale} />
          </div>
          <div ref={scroller} className={styles['scroller']} onScroll={onScroll}>
            <div className={styles['top']} style={{ width: `calc(var(--names) + ${axis.total}px)` }}>
              <div ref={column} className={styles['corner']}>{hasGroups ? t('Group') : t('Record')}</div>
              <TimeHead upper={upper} lower={lower} origin={origin} width={width} />
            </div>
            <div className={styles['body']} style={{ width: `calc(var(--names) + ${axis.total}px)`, height: laid.height + LANE }}>
              <div className={styles['names']}>
                {hasGroups ? <GroupNames rows={shownRows} /> : laid.bars.map(({ item, top }) => (
                  <div key={item.id} data-record={item.id} className={styles['record']} style={{ top, height: LANE }}>
                    <button type="button" data-open="" tabIndex={-1}>{nameOf(item.record.fields)}</button>
                  </div>
                ))}
              </div>
              <div data-area="" role="group" aria-label={t('{view}, records along the time', { view: view.name })} className={styles['area']}>
                <Area bars={drawn} rows={shownRows} ticks={lower} scale={scale} origin={origin} width={width} edge={edge} first={first} last={last} today={today}
                  over={held?.over ?? null} textOf={textOf} can={can} stop={stop} held={isDragging ? preview?.id ?? null : null} waiting={waiting} />
              </div>
            </div>
          </div>
        </div>
        {hasSide && undated && (
          <Undated undated={undated} look={cardLook} canPlace={can.move} pending={waiting} leaving={held?.record.id ?? null} onClose={() => { setHasSide(false); }} />
        )}
      </div>
      {held && <div ref={ghost} className={styles['ghost']} aria-hidden="true"><Card record={held.record} look={cardLook} /></div>}
      {menu && (
        <RecordMenu at={menu} base={base} table={table} actions={actions} onOpen={onOpen} onClose={() => { setMenu(null); }}>
          {menuItem ? dateItems(can, (what, days) => { change(menuItem, what, days); }) : putItem(menu.id)}
        </RecordMenu>
      )}
      <p role="status" className="unseen">{news}</p>
    </>
  );
  function putItem(id: string) {
    const record = undated?.data.record(id);
    const put = (): void => { if (!record) return; void dates.place(record, { start: valueOn(newDay, dated.start) }); goTo({ id }); };
    return record && can.move ? [{ label: newDay === today ? t('Put on today') : t('Put on {day}', { day: dayName(newDay, 'short') }), icon: 'calendar' as const, onSelect: put }] : [];
  }
}
