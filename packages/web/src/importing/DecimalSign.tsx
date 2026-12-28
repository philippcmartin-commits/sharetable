import { DECIMAL_TYPES, t } from '@sharetable/shared';
import type { FieldType } from '@sharetable/shared';
import { Select } from '../parts/Select.tsx';
import { numberMeanings } from './numberMeanings.ts';
import type { DecimalSigns } from './useWritings.ts';
import styles from './NewColumns.module.css';

/** For a column with numbers like 52.520: only a person knows whether that is a bit more than 52 or more than 52 thousand. Nothing is chosen before. */
export function DecimalSign({ type, column, name, signs }: { type: FieldType | undefined; column: number; name: string; signs: DecimalSigns }) {
  const open = signs.of(column);
  if (!open || type === undefined || !DECIMAL_TYPES.has(type)) return null;
  const meanings = numberMeanings(open.example).map(({ decimal, title }) => [decimal, title] as const);
  const options = open.decimal === null ? [['', t('Choose')] as const, ...meanings] : meanings;
  return (
    <span className={styles['order']}>
      <Select<',' | '.' | ''> label={t('Numbers in {column}', { column: name })} value={open.decimal ?? ''} options={options} onChange={(decimal) => { if (decimal !== '') signs.choose(column, decimal); }} />
      <small>{t('What {example} means', { example: open.example })}</small>
    </span>
  );
}
