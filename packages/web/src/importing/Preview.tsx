import { fitsType, t, tCount } from '@sharetable/shared';
import type { FieldType } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import styles from './Preview.module.css';

/** The first rows as a table; values that do not fit the chosen type are marked. */
export function Preview({ headings, types, options = [], rows }: {
  headings: readonly string[];
  types: readonly FieldType[];
  options?: readonly unknown[];
  rows: readonly (readonly string[])[];
}) {
  if (headings.length === 0) return <p>{t('Choose at least one column to see a preview.')}</p>;
  if (rows.length === 0) return <p>{t('There are no rows to preview.')}</p>;
  return (
    <div className={styles['wrap']}>
      <table className={styles['table']}>
        <caption>{tCount(rows.length, 'Preview of the first {count} rows', 'Preview of the first {count} rows')}</caption>
        <thead>
          <tr>{headings.map((heading, at) => <th key={at} scope="col">{heading}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, line) => (
            <tr key={line}>
              {headings.map((_, at) => {
                const value = row[at] ?? '';
                const fits = fitsType(types[at] ?? 'text', value, options[at]);
                return (
                  <td key={at} className={fits ? undefined : styles['bad']}>
                    {value}
                    {!fits && <><Icon name="warn" size={12} /><span className="unseen">{t('Does not fit the type')}</span></>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
