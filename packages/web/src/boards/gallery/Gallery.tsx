import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { Id, ViewConfig } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Empty } from '../../parts/Loading.tsx';
import { Select } from '../../parts/Select.tsx';
import { useStore } from '../../state/store.ts';
import { useAdder } from '../../table/adder.ts';
import { Card, cardAt } from '../cards/Card.tsx';
import type { CardLook } from '../cards/Card.tsx';
import { cardFields, namerOf } from '../cards/cardFields.ts';
import { useRows } from '../cards/useRows.ts';
import { pendingRecords } from '../../table/pendingRecords.ts';
import { RecordMenu, menuAt } from '../RecordMenu.tsx';
import type { MenuAt } from '../RecordMenu.tsx';
import { useBoard } from '../useBoard.ts';
import type { BoardProps } from '../useBoard.ts';
import { useRemembered } from '../useRemembered.ts';
import { GAP, columnCount, nextIndex } from './columns.ts';
import { useSeen } from '../useSeen.ts';
import styles from './Gallery.module.css';

type Config = Extract<ViewConfig, { type: 'gallery' }>;

/** Cards next to each other with a picture on top. Only the rows near the visible part are drawn. */
export default function Gallery(props: BoardProps<Config>) {
  const { base, table, view, open: { data, changes }, config, search, onOpen } = props;
  const { head, opened } = useStore(data.state);
  const waiting = pendingRecords(useStore(changes.state).pending);
  const { actions, news } = useBoard(props);
  const [fit, setFit] = useRemembered(view.id, 'cover', ['cut', 'whole']);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { width } = useSeen(scroller);
  const columns = columnCount(width - 2 * GAP);
  const count = head?.count ?? 0;
  const look = useMemo((): CardLook => ({
    fields: cardFields(table, base, config, [config.coverFieldId]), nameOf: namerOf(table, base), color: config.color, coverFieldId: config.coverFieldId,
    ...(config.coverFieldId ? { cover: { always: true, whole: fit === 'whole' } } : {}), keys: 'Enter',
  }), [table, base, config, fit]);

  const order = useMemo(() => ({ opened, columns, look }), [opened, columns, look]);
  const { tops, first, last, isRushing, reveal } = useRows(scroller, list, {
    order, count: Math.ceil(count / columns), idAt: (row) => { const record = data.at(row * columns); return record && record.id; },
    indexOf: (id) => { const place = data.placeOf(id); return place === null ? null : Math.floor(place / columns); },
  }, 60 + Math.min(8, look.fields.length) * 24 + (config.coverFieldId ? 136 : 0));
  useEffect(() => { if (!isRushing) data.want(first * columns, (last + 1) * columns); }, [data, first, last, columns, isRushing]);

  const [active, setActive] = useState<string | null>(null);
  const wish = useRef<number | null>(null);
  const [, draw] = useState(0);
  const activeAt = active === null ? null : data.placeOf(active);
  const rows = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  for (const place of [activeAt, wish.current]) if (place !== null && place < count && !rows.includes(Math.floor(place / columns))) rows.push(Math.floor(place / columns));
  const stop = activeAt ?? first * columns;
  const hadFocus = list.current !== null && list.current.contains(document.activeElement);
  useLayoutEffect(() => {
    const focus = (id: string): void => { list.current?.querySelector<HTMLElement>(`[data-record="${CSS.escape(id)}"] [data-open]`)?.focus({ preventScroll: true }); };
    const record = wish.current === null ? undefined : data.at(wish.current);
    if (wish.current !== null && record) {
      reveal(Math.floor(wish.current / columns));
      wish.current = null;
      setActive(record.id);
      focus(record.id);
    } else if (hadFocus && document.activeElement === document.body) { const id = data.at(stop)?.id; if (id) focus(id); }
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    actions.onKeyDown(event);
    const card = cardAt(event.target);
    const at = card && data.placeOf(card.id);
    if (at === null || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const to = nextIndex(event.key, at, { count, columns, page: Math.max(1, last - first - 3) });
    if (to === null) return;
    event.preventDefault();
    wish.current = to;
    reveal(Math.floor(to / columns));
    draw((before) => before + 1);
  };

  const canAdd = table.permissions.includes('record.create');
  useAdder(data, canAdd ? () => { void actions.add([]); } : null);
  const { hasBar } = useStore(data.adder);
  const add = <Button icon="plus" onClick={() => { void actions.add([]); }}>{t('New record')}</Button>;
  return (
    <div className={styles['frame']} onKeyDown={onKeyDown}>
      <div className={styles['tools']}>
        {canAdd && !hasBar && add}
        <p>{tCount(count, '{count} record', '{count} records')}</p>
        {config.coverFieldId && <label>{t('Pictures')} <Select label={t('Pictures')} value={fit} options={[['cut', t('Cut to fit')], ['whole', t('Whole')]]} onChange={setFit} /></label>}
      </div>
      <div ref={scroller} className={styles['scroller']}>
        {count === 0 && <Empty title={t('No records here')}><p>{search || config.filter ? t('The search or the filter leaves none over.') : t('New records appear here as cards.')}</p></Empty>}
        <ul ref={list} role="list" aria-label={view.name} className={styles['list']} style={{ height: tops.height }}
          onFocus={(event) => { const card = cardAt(event.target); if (card) setActive(card.id); }}
          onClick={(event) => {
            const card = cardAt(event.target);
            if (card?.wants === 'open') onOpen(card.id as Id<'record'>);
            if (card?.wants === 'menu') setMenu({ anchor: (event.target as Element).closest('[data-menu]') ?? card.element, id: card.id });
          }}
          onContextMenu={(event) => { const at = menuAt(event); if (at) setMenu(at); }}>
          {rows.map((row) => {
            const places = Array.from({ length: Math.min(columns, count - row * columns) }, (_, index) => row * columns + index);
            const isEmpty = isRushing && (activeAt === null || Math.floor(activeAt / columns) !== row);
            const isBlank = isEmpty || places.some((place) => data.at(place) === undefined);
            return (
              <li key={row} role="presentation" data-index={row} data-blank={isBlank ? '' : undefined} className={styles['row']}
                style={{ top: tops.topOf(row), ...(isBlank ? { height: tops.heightOf(row) } : {}) }}>
                <ul role="presentation" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                  {places.map((place) => {
                    const record = isEmpty ? undefined : data.at(place);
                    const isPending = record ? waiting.has(record.id) : false;
                    return <li key={place} aria-setsize={count} aria-posinset={place + 1}><Card record={record} look={look} isStop={place === stop} isPending={isPending} /></li>;
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      </div>
      {menu && <RecordMenu at={menu} base={base} table={table} actions={actions} onOpen={onOpen} onClose={() => { setMenu(null); }} />}
      <p role="status" className="unseen">{news}</p>
    </div>
  );
}
