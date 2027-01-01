import { useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@toastable/shared';
import type { FieldDescription, Id } from '@toastable/shared';
import { doorIn } from '../../../api/door.ts';
import { FIELD_ICONS, isWritable } from '../../../fields/fieldTypes.ts';
import { names } from '../../../look/names.ts';
import { Icon } from '../../../parts/Icon.tsx';
import type { ArrangedProps } from '../../../record/arranging.ts';
import looks from '../../../record/RecordFields.module.css';
import { useBuilding, usePartAt } from '../building.ts';
import type { OpenPart } from '../building.ts';
import { fieldListOf } from '../settings/fieldSettings.ts';
import { AddField } from './AddField.tsx';
import styles from './ArrangedFields.module.css';
import { useChosenField } from './chosen.ts';
import { conditionWords } from './conditionWords.ts';
import { FieldTools } from './FieldTools.tsx';
import { OnAnotherPage } from './OnAnotherPage.tsx';
import type { Beside, Way } from './placing.ts';
import { useFieldDrag } from './useFieldDrag.ts';
import { usePlacing } from './usePlacing.ts';

type FieldId = Id<'field'>;
const WAYS: Readonly<Record<string, Way>> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
/** Without anything to arrange. What a condition hides from readers is marked here too. */
const plainRows = ({ rows, hidden, draw }: Omit<ArrangedProps, 'base'>) => rows.flatMap((row) => row.map((field) => {
  const isOut = hidden.has(field.id);
  return <div key={field.id} data-beside={row.length} className={styles['plain']} data-out={isOut || undefined}><div>{draw(field)}</div>
    {isOut && <p className={styles['sign']}><Icon name="eyeOff" size={12} /><strong>{t('Not for this record')}</strong></p>}</div>;
}));

/** The fields of an open record in the builder. They can be moved, chosen, added and taken off, and what is in them still changes the record. */
export function ArrangedFields(props: ArrangedProps) {
  const { pageId, inDraft } = useBuilding();
  const door = doorIn(props.base.id);
  const item = door ? inDraft(door.item) : undefined;
  const part = usePartAt(item ?? null);
  // A list can open its records on another page, and that one has its own fields.
  if (!door || door.pageId !== pageId || !part || item === undefined) return <div className={names(looks['fields'], looks['rows'])}>{door && door.pageId !== pageId && <OnAnotherPage pageId={door.pageId} />}{plainRows(props)}</div>;
  return <Arranging {...props} {...part} item={item} />;
}
function Arranging({ rows, hidden, draw, item, ...open }: ArrangedProps & OpenPart & { item: number | null }) {
  const { base } = useBuilding();
  const { part, table } = open;
  const grid = useRef<HTMLDivElement>(null);
  const listed = new Map(part.source.fields.map((one) => [one.fieldId, one]));
  const list = fieldListOf(open);
  // Buttons of the page look like fields, but have their place at the end and settings of their own.
  const mine = rows.map((row) => row.filter(({ id }) => listed.has(id))).filter((row) => row.length > 0);
  const others = rows.map((row) => row.filter(({ id }) => !listed.has(id))).filter((row) => row.length > 0);
  const ids = mine.map((row) => row.map(({ id }) => id));
  const nameOf = (id: FieldId): string => table?.fields.find((field) => field.id === id)?.name ?? '';
  const { chosen, choose: chooseField } = useChosenField();
  const placing = usePlacing(item, ids, nameOf);
  const { held, card, onGrab } = useFieldDrag(grid, ids, placing.move);
  /** The focus goes along with what was moved or added, once it is drawn. */
  const following = useRef<FieldId | null>(null);
  const order = JSON.stringify(ids);
  useLayoutEffect(() => {
    const handle = following.current && grid.current?.querySelector<HTMLElement>(`[data-handle="${following.current}"]`);
    if (!handle) return;
    following.current = null;
    if (document.activeElement !== handle) handle.focus({ preventScroll: true });
    handle.closest('[data-field]')?.scrollIntoView({ block: 'nearest' });
  }, [order]);

  const remove = (id: FieldId): void => {
    const flat = ids.flat();
    const next = flat[flat.indexOf(id) + 1] ?? flat[flat.indexOf(id) - 1];
    if (!placing.remove(id)) return;
    grid.current?.querySelector<HTMLElement>(next ? `[data-handle="${next}"]` : '[data-add]')?.focus({ preventScroll: true });
  };
  const onKey = (id: FieldId) => (event: KeyboardEvent<HTMLElement>): void => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || held) return;
    const way = WAYS[event.key];
    if (way) { event.preventDefault(); if (placing.step(id, way)) following.current = id; }
    if (event.key === 'Delete') { event.preventDefault(); remove(id); }
  };
  /** Not where a value is changed, and not on something that does a thing of its own. */
  const isFrame = ({ target, currentTarget }: { target: EventTarget; currentTarget: EventTarget & Element }, canChange: boolean): boolean => {
    // React also tells of what happens in a window that was opened from here, wherever that stands.
    if (!(target instanceof Element) || !currentTarget.contains(target)) return false;
    const over = target.closest('dialog, [popover]');
    if (over && currentTarget.contains(over)) return false;
    // no text
    return !target.closest('a, button, input, textarea, select, [contenteditable], [data-tools]') && !(canChange && target.closest('[data-place="record"]'));
  };
  const add = (to: Beside | null) => (id: FieldId): void => { following.current = id; placing.add(id, to); };
  const missing = (table?.fields ?? []).filter(({ id }) => !listed.get(id)?.shown);
  const hint = 'layout' in part ? t('It then stands in the list too.') : null;
  /** Between the rows, and behind the last one. */
  const gap = (at: number) => {
    const [above, below] = [ids[at - 1]?.[0], ids[at]?.[0]];
    const isHere = held?.to && ((held.to.side === 'above' && ids[at]?.includes(held.to.by)) || (held.to.side === 'below' && ids[at - 1]?.includes(held.to.by)));
    const to: Beside | null = below ? { by: below, side: 'above' } : above ? { by: above, side: 'below' } : null;
    const beside = ids[at]?.length ?? 0;
    // no text
    return <div key={`gap ${at}`} className={styles['gap']} data-drop={isHere ? 'here' : undefined}>
      {beside > 1 && <p className={styles['room']} data-of={beside}>{t('{count} fields beside each other where there is room', { count: beside })}</p>}
      {below && !held && <AddField label={t('Add a field here')} fields={missing} hint={hint} onAdd={add(to)} />}
    </div>;
  };
  const cell = (field: FieldDescription, beside: number) => {
    const { id, name } = field;
    const one = listed.get(id);
    const original = table?.fields.find((other) => other.id === id);
    const canChange = isWritable(field);
    const isChosen = chosen?.fieldId === id;
    const conditional = list.conditional(id);
    const onDown = (event: PointerEvent<HTMLElement>): void => { if (isFrame(event, canChange)) onGrab(id, true)(event); };
    return (
      <div key={id} data-field={id} data-beside={beside} className={styles['cell']} data-chosen={isChosen || undefined} data-held={held?.id === id || undefined} data-out={hidden.has(id) || undefined}
        data-drop={held?.to?.by === id && (held.to.side === 'left' || held.to.side === 'right') ? held.to.side : undefined} onPointerDown={onDown}
        onClick={(event: MouseEvent) => { if (isFrame(event, canChange)) placing.choose(id); }}
        onKeyDown={(event) => { if (event.key === 'Escape' && isChosen && event.target instanceof Element && event.target.closest('[data-tools]')) { event.preventDefault(); chooseField(null); } }}>
        <FieldTools id={id} name={name} isChosen={isChosen} onGrab={onGrab(id, false)} onKey={onKey(id)} onChoose={() => { placing.choose(id); }}
          onConditions={conditional ? () => { placing.choose(id, 'conditions'); } : null} hasConditions={one?.showIf !== undefined}
          onEditable={list.mayEdit && ((original && isWritable(original)) || one?.editable) ? () => { list.setListed(id, { editable: !one?.editable }); } : null} isEditable={one?.editable === true} onRemove={() => { remove(id); }} />
        <div className={styles['value']}>{draw(field)}</div>
        {one?.showIf && table && <p className={styles['sign']}><Icon name={hidden.has(id) ? 'eyeOff' : 'eye'} size={12} />
          <span>{conditionWords(one.showIf, table, base)} {hidden.has(id) && <strong>{t('Not for this record')}</strong>}</span></p>}
      </div>
    );
  };
  const inHand = held && mine.flat().find(({ id }) => id === held.id);
  return (
    <div ref={grid} className={names(looks['fields'], looks['rows'], styles['arranged'])} data-held={held ? '' : undefined}>
      {mine.flatMap((row, at) => [gap(at), ...row.map((field) => cell(field, row.length))])}
      {gap(mine.length)}
      <div className={styles['end']}><AddField fields={missing} hint={hint} onAdd={add(null)} /></div>
      {plainRows({ rows: others, hidden, draw })}
      {inHand && createPortal(<div ref={card} className={styles['card']} aria-hidden="true"><Icon name={FIELD_ICONS[inHand.type]} size={14} />{inHand.name}</div>, document.body)}
    </div>
  );
}
