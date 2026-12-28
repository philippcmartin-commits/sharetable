import { t } from '@sharetable/shared';
import type { FieldDescription, Id } from '@sharetable/shared';
import { Select } from '../parts/Select.tsx';
import { DayOrder } from './DayOrder.tsx';
import { DecimalSign } from './DecimalSign.tsx';
import type { Asked } from './useWritings.ts';
import styles from './ExistingColumns.module.css';

/** For each file column, the field of an existing table that gets it, or none. */
export function ExistingColumns({ columns, mapping, offered, asked, onChange }: {
  columns: readonly string[];
  mapping: readonly (Id<'field'> | null)[];
  offered: readonly FieldDescription[];
  asked: Asked;
  onChange: (next: (Id<'field'> | null)[]) => void;
}) {
  if (offered.length === 0) return null;
  const options = [['', t('Don\'t import')] as const, ...offered.map((field) => [field.id, field.name] as const)];
  return (
    <div className={styles['wrap']}>
      <table className={styles['table']}>
        <thead>
          <tr><th scope="col">{t('File column')}</th><th scope="col">{t('Table field')}</th></tr>
        </thead>
        <tbody>
          {columns.map((name, index) => (
            <tr key={index}>
              <th scope="row">{name}</th>
              <td>
                <Select
                  label={t('Table field for column {number}', { number: index + 1 })}
                  value={mapping[index] ?? ''}
                  options={options}
                  onChange={(value) => {
                    const next = mapping.map((one, at) => (at === index ? (value === '' ? null : value as Id<'field'>) : one));
                    onChange(next);
                  }}
                />
                <DayOrder type={offered.find(({ id }) => id === mapping[index])?.type} column={index} name={name} orders={asked.orders} />
                <DecimalSign type={offered.find(({ id }) => id === mapping[index])?.type} column={index} name={name} signs={asked.signs} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles['hint']}>{t('Fields filled by the server or that you can\'t change are not listed. An empty cell in the file stays empty. A field without a column gets its default value, if it has one.')}</p>
    </div>
  );
}
