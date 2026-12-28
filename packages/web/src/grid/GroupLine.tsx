import { locale, t } from '@sharetable/shared';
import type { FieldDescription, ReadCell } from '@sharetable/shared';
import { CellView } from '../fields/CellView.tsx';
import type { Look } from '../fields/look.ts';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import type { Column } from './columns.ts';
import type { Line } from './lines.ts';
import { summaryText } from './summaryText.ts';
import type { Asked } from './summaryText.ts';
import styles from './Grid.module.css';

const NUMBERS = new Intl.NumberFormat(locale());
const EMPTY = t('Empty');
export const groupId = (row: number): string => `group-${row}`;
/** The head of a group: what its records have in common, how many there are, and their sums below the right columns. */
export function GroupLine({ line, field, look, columns, first, last, asked, isActive, onToggle, onAdd }: {
  line: Extract<Line, { kind: 'group' }>; field: FieldDescription | undefined; look: Look; columns: readonly Column[]; first: number; last: number; asked: readonly Asked[];
  /** It has the focus. */ isActive: boolean; onToggle: () => void; onAdd: (() => void) | null;
}) {
  const { group, isClosed, top, height, row } = line;
  const isEmpty = group.value === null || (Array.isArray(group.value) && group.value.length === 0);
  return (
    <div role="row" aria-rowindex={row} className={names(styles['group'], isActive && styles['chosen'])} style={{ top, height }} data-level={group.level}>
      <div className={styles['frozen']}>
        <div role="gridcell" id={groupId(row)} aria-colindex={1} aria-selected={isActive} className={styles['groupName']} style={{ paddingInlineStart: 8 + group.level * 16 }}>
          <button type="button" tabIndex={-1} aria-expanded={!isClosed} onClick={onToggle}>
            <Icon name={isClosed ? 'right' : 'down'} size={12} /><span className="unseen">{field?.name}</span>
            {isEmpty ? <em>{EMPTY}</em> : <CellView value={group.value as ReadCell} look={look} size="line" />}
            <span className={styles['count']}>{NUMBERS.format(group.count)}</span>
          </button>
          {onAdd && <IconButton icon="plus" label={t('New record in this group')} tabIndex={-1} onClick={onAdd} />}
        </div>
      </div>
      <div className={styles['cells']}>
        {asked.map((one, index) => {
          const at = columns.findIndex((column) => column.field.id === one.field.id);
          const column = columns[at];
          return column && !column.isPrimary && at >= first && at <= last && <div key={`${one.field.id}`} role="gridcell" aria-colindex={at + 2} className={styles['sum']} style={{ left: column.left,
            width: column.width }}>{summaryText(one, group.summaries[index] ?? null)}</div>;
        })}
      </div>
    </div>
  );
}
