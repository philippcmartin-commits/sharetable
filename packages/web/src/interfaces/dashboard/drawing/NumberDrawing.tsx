import type { CSSProperties } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { DashboardItem, ItemAnswer, TableDescription } from '@sharetable/shared';
import { measureOf, shortText, valueText } from './data/measure.ts';
import styles from './Drawing.module.css';

/** Longer ones are shown short, with the exact value below. */
const MOST_LETTERS = 16;
export function NumberDrawing({ item, answer, table, timeZone }: {
  item: Extract<DashboardItem, { kind: 'number' }>; answer: Extract<ItemAnswer, { kind: 'number' }>; table: TableDescription; timeZone: string;
}) {
  const measure = measureOf(item.measure, table, timeZone);
  const { value, count } = answer;
  const exact = valueText(value, measure);
  const isLong = typeof value === 'number' && exact.length > MOST_LETTERS;
  const text = isLong ? shortText(value, measure) : exact;
  const { name } = measure;
  const what = measure.how === 'count' ? (count === 1 ? t('Record') : t('Records'))
    : value === null ? tCount(count, '{name}: nothing to measure in {count} record', '{name}: nothing to measure in {count} records', { name })
      : `${name}, ${tCount(count, '{count} record', '{count} records')}`;
  return (
    <div className={styles['number']}>
      <p className={styles['value']} style={{ '--letters': Math.max(4, text.length) } as CSSProperties}>{text}</p>
      {isLong && <p className={styles['exact']}>{exact}</p>}
      <p className={styles['what']}>{what}</p>
    </div>
  );
}
