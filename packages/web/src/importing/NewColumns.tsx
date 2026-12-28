import { FIELD_NAMES } from '../fields/fieldTypes.ts';
import { IMPORT_TYPES, t } from '@sharetable/shared';
import type { FieldType, ImportType } from '@sharetable/shared';
import { Select } from '../parts/Select.tsx';
import { NAMING_IMPORT_TYPES, fixNamingType } from './columns.ts';
import type { NewColumn } from './columns.ts';
import { DayOrder } from './DayOrder.tsx';
import { DecimalSign } from './DecimalSign.tsx';
import type { Asked } from './useWritings.ts';
import styles from './NewColumns.module.css';

const typesFor = (naming: boolean): readonly (readonly [FieldType, string])[] =>
  (naming ? NAMING_IMPORT_TYPES : IMPORT_TYPES).map((type) => [type, FIELD_NAMES[type]] as const);

/** Name, type and take-checkbox for each column of a new table. `linkOf`: the table that a column leads to, if it becomes a link and so has no other type. */
export function NewColumns({ columns, asked, linkOf = () => null, onChange }: {
  columns: readonly NewColumn[]; asked: Asked; linkOf?: (source: number) => string | null; onChange: (next: NewColumn[]) => void;
}) {
  const firstTaken = columns.findIndex(({ include }) => include);
  const change = (index: number, changes: Partial<NewColumn>): void => {
    onChange(fixNamingType(columns.map((column, at) => (at === index ? { ...column, ...changes } : column))));
  };
  return (
    <div className={styles['wrap']}>
      <table className={styles['table']}>
        <thead>
          <tr><th scope="col">{t('Number|position')}</th><th scope="col">{t('Name')}</th><th scope="col">{t('Type')}</th><th scope="col">{t('Take|column')}</th></tr>
        </thead>
        <tbody>
          {columns.map((column, index) => ({ column, index, leadsTo: linkOf(column.source) })).map(({ column, index, leadsTo }) => (
            <tr key={column.source}>
              <th scope="row" className={styles['number']}>{index + 1}</th>
              <td>
                <input className={styles['name']} aria-label={t('Name of column {number}', { number: index + 1 })} value={column.name} maxLength={255}
                  onChange={({ target }) => { change(index, { name: target.value }); }} />
              </td>
              <td>
                {leadsTo !== null ? <span className={styles['link']}>{t('Link to {table}', { table: leadsTo })}</span> : <Select
                  label={t('Type of column {number}', { number: index + 1 })}
                  value={column.type}
                  options={typesFor(index === firstTaken)}
                  onChange={(type) => { change(index, { type: type as ImportType }); }}
                />}
                <DayOrder type={column.type} column={column.source} name={column.name} orders={asked.orders} />
                <DecimalSign type={column.type} column={column.source} name={column.name} signs={asked.signs} />
              </td>
              <td>
                <input
                  type="checkbox"
                  checked={column.include}
                  aria-label={t('Take column {number}', { number: index + 1 })}
                  onChange={({ target }) => { change(index, { include: target.checked }); }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles['hint']}>{t('The first taken column names each record, so choose a type that can do that.')}</p>
    </div>
  );
}
