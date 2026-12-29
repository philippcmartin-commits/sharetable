import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { t } from '@toastable/shared';
import { FIELD_ICONS } from '../fields/fieldTypes.ts';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { SignAt } from '../syncs/SignAt.tsx';
import type { Sign } from '../syncs/signs.ts';
import type { Column } from './columns.ts';
import { NARROWEST, NUMBER } from './sizes.ts';
import styles from './Grid.module.css';

export interface HeaderActions {
  onSelect(column: number, extend: boolean): void; /** null: there is nothing to set, as on a page of an interface. */ onMenu: ((column: number, anchor: Element | DOMRect) => void) | null;
  /** While dragging, and once more at the end. */ onResize(column: number, width: number, isDone: boolean): void;
  /** Puts a column in front of another one; `before` can be the number of columns. */ onMove(column: number, before: number): void;
  onAddField: ((anchor: Element) => void) | null;
}
/** Names of the fields. The grid is one stop for the Tab key, so everything here is also in the menu of a cell or of its column (Shift+F10, Alt+Down). Drag an edge to change the width, the name to move the column. */
export function GridHeader({ columns, first, last, sorted, actions, allChecked, onCheckAll, right, signOf, zoneOf }: {
  columns: readonly Column[]; first: number; last: number; sorted: ReadonlyMap<string, 'asc' | 'desc'>; actions: HeaderActions; allChecked: boolean; onCheckAll: () => void; /** Right edge of the last column. */ right: number;
  /** A field that a sync brings. */ signOf: (fieldId: string) => Sign | null; /** One that shows times in another zone than the base. */ zoneOf: (field: Column['field']) => Sign | null;
}) {
  const [target, setTarget] = useState<number | null>(null);
  const drag = useRef<{ kind: 'width' | 'move'; column: number; x: number; width: number; moved: boolean } | null>(null);
  const start = (event: PointerEvent, kind: 'width' | 'move', column: number): void => {
    if (event.button !== 0) return;
    drag.current = { kind, column, x: event.clientX, width: columns[column]?.width ?? 0, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.stopPropagation();
  };
  const move = (event: PointerEvent): void => {
    const now = drag.current;
    if (!now || (!now.moved && Math.abs(event.clientX - now.x) < 4)) return;
    now.moved = true;
    if (now.kind === 'width') { actions.onResize(now.column, Math.max(NARROWEST, now.width + event.clientX - now.x), false); return; }
    // Beside the middle of the column below the pointer.
    const over = document.elementsFromPoint(event.clientX, event.clientY).find((one): one is HTMLElement => one instanceof HTMLElement && one.dataset['header'] !== undefined);
    if (!over) return;
    const box = over.getBoundingClientRect();
    setTarget(Math.max(1, Number(over.dataset['header']) + (event.clientX > box.left + box.width / 2 ? 1 : 0)));
  };
  const end = (event: PointerEvent): void => {
    const now = drag.current;
    drag.current = null;
    if (!now) return;
    if (now.kind === 'width') { if (now.moved) actions.onResize(now.column, Math.max(NARROWEST, now.width + event.clientX - now.x), true); } else if (!now.moved) actions.onSelect(now.column, event.shiftKey);
    else if (target !== null && target !== now.column && target !== now.column + 1) actions.onMove(now.column, target);
    setTarget(null);
  };
  const head = (index: number) => {
    const column = columns[index];
    if (!column) return null;
    const { field, width, left, isPrimary } = column;
    const direction = sorted.get(field.id);
    return (
      <div key={field.id} role="columnheader" aria-colindex={index + 2} aria-sort={direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined} data-header={index} title={field.description || undefined}
        className={names(styles['head'], target === index && styles['before'], target === index + 1 && index === columns.length - 1 && styles['after'])} style={isPrimary ? { width } : { width, left }}
        onPointerDown={(event) => { if (!isPrimary) start(event, 'move', index); else actions.onSelect(index, event.shiftKey); }} onPointerMove={move} onPointerUp={end}
        onContextMenu={(event) => { if (!actions.onMenu) return; event.preventDefault(); actions.onMenu(index, new DOMRect(event.clientX, event.clientY, 0, 0)); }}>
        <Icon name={FIELD_ICONS[field.type]} size={14} /><span>{field.name}</span><SignAt sign={signOf(field.id)} /><SignAt sign={zoneOf(field)} />{direction && <Icon name={direction === 'asc' ? 'arrowUp' : 'arrowDown'} size={12} />}
        {actions.onMenu && <span className={styles['menu']} onPointerDown={(event) => { event.stopPropagation(); }}><IconButton icon="down" label={t('More about {name}', { name: field.name })} tabIndex={-1}
          onClick={(event) => { actions.onMenu?.(index, event.currentTarget); }} /></span>}
        <span className={styles['edge']} onPointerDown={(event) => { start(event, 'width', index); }} onPointerMove={move} onPointerUp={end} />
      </div>
    );
  };
  return (
    <div role="row" aria-rowindex={1} className={styles['header']} style={{ minWidth: NUMBER + right + 80 }}>
      <div className={styles['frozen']}>
        <div role="columnheader" aria-colindex={1} className={styles['number']}><input type="checkbox" tabIndex={-1} checked={allChecked} onChange={onCheckAll} aria-label={t('Choose all records')} /></div>
        {columns[0]?.isPrimary && head(0)}
      </div>
      <div className={styles['cells']}>
        {Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => head(first + index))}
        {actions.onAddField && <span className={styles['addField']} style={{ left: right }}><IconButton icon="plus" label={t('Add a field')} tabIndex={-1} onClick={(event) => { actions.onAddField?.(event.currentTarget); }} /></span>}
      </div>
    </div>
  );
}
