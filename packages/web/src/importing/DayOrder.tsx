import { t } from '@sharetable/shared';
import type { FieldType } from '@sharetable/shared';
import { Select } from '../parts/Select.tsx';
import type { DayOrders } from './useWritings.ts';
import styles from './NewColumns.module.css';

/** For a column with days like 01/02/2025: only a person knows which part is the day. Nothing where the values tell, or where no days are wanted. */
export function DayOrder({ type, column, name, orders }: { type: FieldType | undefined; column: number; name: string; orders: DayOrders }) {
  const dayFirst = orders.of(column);
  if (dayFirst === null || (type !== 'date' && type !== 'dateTime')) return null;
  return (
    <span className={styles['order']}>
      <Select<'day' | 'month'> label={t('Dates in {column}', { column: name })} value={dayFirst ? 'day' : 'month'}
        options={[['day', t('Day first')], ['month', t('Month first')]]} onChange={(value) => { orders.choose(column, value === 'day'); }} />
      <small>{t('Can be read both ways')}</small>
    </span>
  );
}
