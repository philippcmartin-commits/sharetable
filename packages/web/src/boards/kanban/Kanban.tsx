import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription, Id, ListHead, ViewConfig } from '@sharetable/shared';
import { isWritable } from '../../fields/fieldTypes.ts';
import { guess } from '../../fields/guess.ts';
import { Menu } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useStore } from '../../state/store.ts';
import { useAdder } from '../../table/adder.ts';
import { pendingKey } from '../../table/Changes.ts';
import type { Stretch } from '../../table/stretches.ts';
import type { Known } from '../../table/TableData.ts';
import { Card, cardAt } from '../cards/Card.tsx';
import type { CardLook } from '../cards/Card.tsx';
import { cardFields, namerOf } from '../cards/cardFields.ts';
import type { CardListHandle } from '../cards/CardList.tsx';
import { pendingRecords } from '../../table/pendingRecords.ts';
import { RecordMenu, menuAt } from '../RecordMenu.tsx';
import { useBoard } from '../useBoard.ts';
import type { BoardProps } from '../useBoard.ts';
import { useDrag } from '../useDrag.ts';
import { stacksOf, stretchesOf } from './stacks.ts';
import type { Stack as StackPart } from './stacks.ts';
import { Stack } from './Stack.tsx';
import { useSeen } from '../useSeen.ts';
import styles from './Kanban.module.css';

/** The same as in Kanban.module.css, with the gap. */ const WIDTH = 292;
const AHEAD = 20;
interface Moving { record: Known; from: string; to: string; /** How far down in the board the card was let go. */ spot: number }
type Config = Extract<ViewConfig, { type: 'kanban' }>;

/** One stack for each value of a field. A card that is put into another stack gets the value of that one. */
export default function Kanban(props: BoardProps<Config>) {
  const { base, table, open: { data, changes }, config, onOpen } = props;
  const { head, opened } = useStore(data.state);
  const { pending } = useStore(changes.state);
  const { actions, news } = useBoard(props);
  useAdder(data, table.permissions.includes('record.create') ? () => { void actions.add([]); } : null);
  const board = useRef<HTMLDivElement>(null);
  const viewport = useSeen(board);
  const field = table.fields.find(({ id }) => id === config.stackFieldId) as FieldDescription;
  const canMove = isWritable(field);
  const look = useMemo((): CardLook => ({
    fields: cardFields(table, base, config, [config.stackFieldId, config.coverFieldId]), nameOf: namerOf(table, base), color: config.color, coverFieldId: config.coverFieldId,
    keys: canMove ? 'Enter Shift+ArrowRight Shift+ArrowLeft M' /* no text */ : 'Enter',
  }), [table, base, config, canMove]);
  const stacks = useMemo(() => stacksOf(field, head?.groups ?? []), [field, head]);
  const byKey = useMemo(() => new Map(stacks.map((stack) => [stack.key, stack])), [stacks]);
  const waiting = useMemo(() => pendingRecords(pending), [pending]);
  const [active, setActive] = useState<string | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [held, setHeld] = useState<{ record: Known; over: string | null } | null>(null);
  const [menu, setMenu] = useState<{ anchor: Element | DOMRect; record: Known; kind: 'card' | 'stacks' } | null>(null);
  const lists = useRef(new Map<string, CardListHandle>());
  const tops = useRef(new Map<string, number>());
  const ghost = useRef<HTMLDivElement>(null);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => { release.current?.(); }, []);

  const [firstStack, lastStack] = [Math.max(0, Math.floor((viewport.left - WIDTH) / WIDTH)), Math.min(stacks.length, Math.ceil((viewport.left + viewport.width + WIDTH) / WIDTH))];
  const seen = useRef(new Map<string, Stretch>());
  const want = useCallback((): void => { data.wantEach((one: ListHead) => stretchesOf(field, one, seen.current), AHEAD); }, [data, field]);
  const shownKeys = stacks.slice(firstStack, lastStack).map(({ key }) => key).join(' ');
  useEffect(() => { for (const key of seen.current.keys()) if (!shownKeys.split(' ').includes(key)) seen.current.delete(key); want(); }, [shownKeys, want]);

  const stackAt = (id: string): StackPart | undefined => {
    const place = data.placeOf(id);
    return place === null ? undefined : stacks.find(({ start, count }) => place >= start && place < start + count);
  };
  /** Goes to a card in a stack that may be out of sight. */
  const wish = useRef<{ key: string; index: number } | null>(null);
  const goTo = (key: string, index: number): void => {
    const at = stacks.findIndex((stack) => stack.key === key);
    const element = board.current;
    if (at < 0 || !element) return;
    const [left, right] = [at * WIDTH, (at + 1) * WIDTH];
    if (left < element.scrollLeft) element.scrollLeft = left; else if (right > element.scrollLeft + element.clientWidth) element.scrollLeft = Math.min(left, right - element.clientWidth + WIDTH / 8);
    wish.current = { key, index };
    const list = lists.current.get(key);
    if (list) { wish.current = null; list.go(index); }
  };
  const [, draw] = useState(0);
  /** After a move the focus goes along with the card, so one sees where it stands now. */
  const follow = useRef<string | null>(null);
  useEffect(() => {
    if (wish.current) goTo(wish.current.key, wish.current.index);
    const [id, stack] = [follow.current, follow.current && stackAt(follow.current)];
    if (!id || !stack || moving) return;
    follow.current = null;
    goTo(stack.key, (data.placeOf(id) ?? stack.start) - stack.start);
  });

  const move = async (record: Known, to: StackPart, spot = 0): Promise<void> => {
    const from = stackAt(record.id);
    if (moving || !from || from.key === to.key) return;
    setMoving({ record, from: from.key, to: to.key, spot });
    const shown = guess(field, to.value);
    const isWaiting = pending.has(pendingKey(record.id, field.id));
    const isSaved = await actions.attempt(() => changes.edit([{ id: record.id, fields: { [field.id]: to.value }, ...(isWaiting ? {} : { ifRevision: record.revision }) }], {
      label: t('Move to {name}|change', { name: to.name }), ...(shown === undefined ? {} : { shown: () => ({ [field.id]: shown }) }),
    }));
    if (isSaved) {
      await data.reopen(record.id as Id<'record'>);
      if (data.placeOf(record.id) === null) say(t('The record was saved, but the filter of this view hides it now.'));
      else { follow.current = record.id; actions.announce(t('{record} moved to {stack}', { record: look.nameOf(record.fields), stack: to.name })); }
    }
    setMoving(null);
  };
  const step = (record: Known, by: 1 | -1): void => {
    const next = stacks[stacks.findIndex(({ key }) => key === stackAt(record.id)?.key) + by];
    if (next) void move(record, next); else actions.announce(by > 0 ? t('This is the last stack') : t('This is the first stack'));
  };
  /** From the edge of the window to the edge of the first stack. */
  const inside = (x: number): number => x - (board.current?.getBoundingClientRect().left ?? 0) + (board.current?.scrollLeft ?? 0);
  const keyAt = (x: number): string | null => stacks[Math.floor(inside(x) / WIDTH)]?.key ?? null;
  const drop = (): void => { setHeld(null); release.current?.(); release.current = null; };
  const place = (at: { x: number; y: number }): void => { if (ghost.current) ghost.current.style.translate = `${at.x - WIDTH / 2}px ${at.y - 20}px`; }; // no text
  const drag = useDrag<Known>(board, {
    grab: (target) => { const card = cardAt(target); return canMove && !moving && card && card.wants !== 'menu' && !target.closest('a[href]') ? data.record(card.id) ?? null : null; },
    onStart: (record) => { release.current = data.hold(); setHeld({ record, over: null }); },
    onMove: (_, at) => { place(at); const over = keyAt(at.x); setHeld((before) => (before && before.over !== over ? { ...before, over } : before)); },
    onDrop: (record, at) => {
      drop();
      const [box, to] = [board.current?.getBoundingClientRect(), byKey.get(keyAt(at.x) ?? '')];
      if (to && box) void move(record, to, at.y - box.top);
    },
    onCancel: drop,
    scrollers: ({ x }) => { const key = keyAt(x); return [board.current, key && board.current?.querySelector(`[data-stack="${CSS.escape(key)}"] [data-cards]`)].map((one) => one || null); },
  });

  const onKeyDown = (event: KeyboardEvent): void => {
    actions.onKeyDown(event, () => { follow.current = active; draw((before) => before + 1); });
    const card = cardAt(event.target);
    const [record, stack] = card ? [data.record(card.id), stackAt(card.id)] : [];
    if (!card || !record || !stack || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const by = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (by !== 0) {
      event.preventDefault();
      if (event.shiftKey) { if (canMove) step(record, by); return; }
      const others = by > 0 ? stacks.slice(stacks.indexOf(stack) + 1) : stacks.slice(0, stacks.indexOf(stack)).toReversed();
      const next = others.find(({ count }) => count > 0);
      // About as far down as the card one comes from.
      if (next) goTo(next.key, (lists.current.get(next.key)?.firstShown() ?? 0) + Math.max(0, (data.placeOf(card.id) ?? 0) - stack.start - (lists.current.get(stack.key)?.firstShown() ?? 0)));
    } else if (event.key.toLowerCase() === 'm' && canMove) { event.preventDefault(); setMenu({ anchor: card.element, record, kind: 'stacks' }); }
  };
  const onClick = (event: MouseEvent): void => {
    const card = cardAt(event.target);
    const record = card && data.record(card.id);
    if (record && card.wants === 'menu') setMenu({ anchor: (event.target as Element).closest('[data-menu]') ?? card.element, record, kind: 'card' });
    if (record && card.wants === 'open') onOpen(record.id as Id<'record'>);
  };
  const moves = (record: Known): MenuItem[] => {
    const at = stacks.findIndex(({ key }) => key === stackAt(record.id)?.key);
    const [before, after] = [stacks[at - 1], stacks[at + 1]];
    return [
      ...(canMove && after ? [{ label: t('Move to {name}', { name: after.name }), icon: 'right' as const, hint: t('Shift+→'), onSelect: () => { step(record, 1); } }] : []),
      ...(canMove && before ? [{ label: t('Move to {name}', { name: before.name }), icon: 'left' as const, hint: t('Shift+←'), onSelect: () => { step(record, -1); } }] : []),
      ...(canMove ? [{ label: t('Move to another stack…'), icon: 'kanban' as const, hint: 'M', onSelect: () => { if (menu) setMenu({ ...menu, kind: 'stacks' }); } }] : []),
    ];
  };

  const closeMenu = (): void => { setMenu(null); };

  return (
    <div className={styles['frame']} onKeyDown={onKeyDown}>
      {head && !head.groups && <p className={styles['note']}>
        {t('There are too many different values in “{field}” for stacks. Filter the view, or choose another field under “Stacks”.', { field: field.name })}</p>}
      {!canMove && <p className={styles['note']}>{t('Cards stay in their stacks, because you may not change “{field}”.', { field: field.name })}</p>}
      <div ref={board} className={styles['board']} data-held={held ? '' : undefined} {...drag} onClick={onClick} onContextMenu={(event) => {
        const at = menuAt(event);
        const record = at && data.record(at.id);
        if (record) setMenu({ anchor: at.anchor, record, kind: 'card' });
      }}>
        <div className={styles['stacks']} style={{ width: stacks.length * WIDTH }}>
          {stacks.slice(firstStack, lastStack).map((stack, index) => (
            <Stack key={stack.key} stack={stack} data={data} opened={opened} look={look} left={(firstStack + index) * WIDTH} active={active} onActive={setActive} pending={waiting}
              ref={(list) => { if (list) lists.current.set(stack.key, list); return () => { lists.current.delete(stack.key); }; }} leaving={moving?.record.id ?? held?.record.id ?? null}
              isTarget={held !== null && held.over === stack.key} change={moving ? Number(moving.to === stack.key) - Number(moving.from === stack.key) : 0}
              onAdd={table.permissions.includes('record.create') && (canMove || stack.value === null) ? () => { void actions.add([{ fieldId: field.id, value: stack.value }]); } : null}
              onSeen={(from, to) => { seen.current.set(stack.key, [from, to]); want(); }} top={tops.current.get(stack.key) ?? 0} onScroll={(top) => { tops.current.set(stack.key, top); }} />
          ))}
          {moving && (
            <div className={styles['arriving']} aria-hidden="true" style={{ left: stacks.findIndex(({ key }) => key === moving.to) * WIDTH, top: Math.max(48, moving.spot - 20) }}>
              <Card record={moving.record} look={look} isPending />
            </div>
          )}
        </div>
      </div>
      {held && <div ref={ghost} className={styles['ghost']} aria-hidden="true"><Card record={held.record} look={look} /></div>}
      {menu?.kind === 'card' && <RecordMenu at={{ anchor: menu.anchor, id: menu.record.id }} base={base} table={table} actions={actions} onOpen={onOpen} onClose={closeMenu}>{moves(menu.record)}</RecordMenu>}
      {menu?.kind === 'stacks' && (
        <Menu anchor={menu.anchor} label={t('Move to')} onClose={closeMenu}
          items={stacks.map((stack) => ({ label: stack.name, checked: stack.key === stackAt(menu.record.id)?.key, onSelect: () => { void move(menu.record, stack); } }))} />
      )}
      <p role="status" className="unseen">{news}</p>
    </div>
  );
}
