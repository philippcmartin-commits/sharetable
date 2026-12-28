import { locale, t } from '@sharetable/shared';
import type { Summary, SummaryValue } from '@sharetable/shared';
import type { Look } from '../fields/look.ts';
import type { Column } from './columns.ts';
import { summaryName, summaryText } from './summaryText.ts';
import type { Asked } from './summaryText.ts';
import { NUMBER } from './sizes.ts';
import styles from './Grid.module.css';

const NUMBERS = new Intl.NumberFormat(locale());
/** How many records there are, and one summary per column. A click on it chooses another one. */
export function GridFooter({ columns, looks, first, last, count, asked, values, right, onChoose }: {
  columns: readonly Column[]; looks: readonly Look[]; first: number; last: number; count: number | null;
  asked: readonly Asked[]; values: readonly SummaryValue[]; /** Right edge of the last column. */ right: number; /** null: nobody can choose here. */ onChoose: ((column: number, anchor: Element) => void) | null;
}) {
  const cell = (index: number) => {
    const column = columns[index];
    const look = looks[index];
    if (!column || !look) return null;
    const at = asked.findIndex(({ field }) => field.id === column.field.id);
    const one = asked[at];
    const kind: Summary | undefined = one?.kind;
    if (!onChoose && !one) return null;
    return (
      <button key={column.field.id} type="button" tabIndex={-1} className={styles['summary']} style={column.isPrimary ? { width: column.width } : { left: column.left, width: column.width }}
        aria-label={kind ? t('Summary of {field}: {summary}', { field: column.field.name, summary: summaryName(kind, look) }) : t('Summary of {field}', { field: column.field.name })}
        disabled={!onChoose} onClick={(event) => { onChoose?.(index, event.currentTarget); }}>
        {one && kind ? <><small>{summaryName(kind, look)}</small> {summaryText(one, values[at] ?? null)}</> : <small className={styles['choose']}>{t('Summary')}</small>}
      </button>
    );
  };
  return (
    <div className={styles['footer']} style={{ minWidth: NUMBER + right + 80 }}>
      <div className={styles['frozen']}>
        <div className={styles['number']} title={t('Records')}>{count === null ? '' : NUMBERS.format(count)}</div>
        {columns[0]?.isPrimary && cell(0)}
      </div>
      <div className={styles['cells']}>{Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => cell(first + index))}</div>
    </div>
  );
}
