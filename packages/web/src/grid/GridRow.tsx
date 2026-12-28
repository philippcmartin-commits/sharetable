import { memo, useState } from 'react';
import type { ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import { RecordButton } from '../clicks/RecordButton.tsx';
import { CellView } from '../fields/CellView.tsx';
import { isWritable } from '../fields/fieldTypes.ts';
import { isNumeric } from '../fields/look.ts';
import type { Look } from '../fields/look.ts';
import type { CellSize } from '../fields/types.ts';
import { names } from '../look/names.ts';
import { pendingKey } from '../table/Changes.ts';
import { Icon } from '../parts/Icon.tsx';
import type { Known } from '../table/TableData.ts';
import type { Column } from './columns.ts';
import styles from './Grid.module.css';

export const cellId = (place: number, column: number): string => `cell-${place}-${column}`;
interface Props {
  /** undefined: still loading. null: gone. */ record: Known | null | undefined;
  place: number; /** Number of the line for screen readers. */ row: number; top: number; height: number; columns: readonly Column[]; looks: readonly Look[]; size: CellSize; first: number; last: number;
  /** Selected columns, -1 for none. */ from: number; to: number; /** Column with the focus. */ active: number; /** Column with the handle for filling. */ handle: number;
  isChecked: boolean; /** How many it has. 0 also for whoever reads none. */ comments: number; pending: ReadonlySet<string>; hue: string | undefined; /** Drawn in this column, -1 for none. */ editorAt: number; editor: ReactNode;
}
/** One record. It only draws again when one of these is another one, so scrolling draws new rows and nothing else. */
export const GridRow = memo(function GridRow({ record, place, row, top, height, columns, looks, size, first, last, from, to, active, handle, isChecked, comments, pending, hue, editorAt, editor }: Props) {
  // Only the row under the pointer needs its buttons, and the one with the chosen cell, because a finger rests on none. Drawing them for all makes fast scrolling a good deal slower.
  const [isUnder, setHovered] = useState(false);
  const isHovered = isUnder || active >= 0;
  const cell = (index: number): ReactNode => {
    const column = columns[index];
    const look = looks[index];
    if (!column || !look) return null;
    const { field, width, left } = column;
    return (
      <div key={field.id} role="gridcell" id={cellId(place, index)} aria-colindex={index + 2} aria-selected={index >= from && index <= to} aria-readonly={!isWritable(field) || undefined} data-column={index}
        className={names(styles['cell'], isNumeric(look) && styles['right'], index >= from && index <= to && styles['selected'], index === active && styles['active'], index === 0 && comments > 0 && styles['noted'],
          record && pending.has(pendingKey(record.id, field.id)) && styles['pending'])}
        style={column.isPrimary ? { width } : { width, left }}>
        <div className={styles['value']}>{record ? look.as === 'button' ? <RecordButton field={field} recordId={record.id} look={look} tabIndex={-1} />
          : <CellView value={record.fields[field.id] as never} look={look} size={size} /> : record === undefined && index === first ? <span className={styles['blank']} /> : null}</div>
        {index === 0 && comments > 0 && <button type="button" tabIndex={-1} data-comments="" className={styles['comments']} title={tCount(comments, '{count} comment', '{count} comments')}
          aria-label={tCount(comments, '{count} comment', '{count} comments')}><Icon name="comment" size={12} />{comments > 99 ? '99+' : comments}</button>}
        {index === editorAt && editor}
        {index === handle && !editor && <span data-handle="" className={styles['handle']} />}
      </div>
    );
  };
  // Out of sight too: the cell with the focus has to be there for screen readers, and the one that is edited would lose what was typed.
  const drawn = Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
  for (const one of new Set([active, editorAt])) if (one >= 0 && (one < first || one > last) && !columns[one]?.isPrimary) drawn.push(one);
  return (
    <div role="row" aria-rowindex={row} data-place={place} className={names(styles['row'], isChecked && styles['checked'])} style={{ top, height }}
      onPointerEnter={() => { setHovered(true); }} onPointerLeave={() => { setHovered(false); }}>
      <div className={styles['frozen']}>
        <div role="rowheader" aria-colindex={1} className={styles['number']} data-hue={hue}>
          {record && (isHovered || isChecked) ? <input type="checkbox" checked={isChecked} readOnly
            tabIndex={-1} data-check="" aria-label={t('Choose record {number}', { number: String(place + 1) })} /> : <span aria-hidden="true">{place + 1}</span>}
          {record && isHovered && <button type="button" tabIndex={-1} data-open="" title={t('Open record (Space)')} aria-label={t('Open record {number}', { number: String(place + 1) })}><Icon name="expand" size={12} /></button>}
        </div>
        {columns[0]?.isPrimary && cell(0)}
      </div>
      <div className={styles['cells']}>
        {record === null ? <p className={styles['gone']}>{t('This record was deleted or is out of sight now.')}</p> : drawn.map(cell)}
      </div>
    </div>
  );
});
