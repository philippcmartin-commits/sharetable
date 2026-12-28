import { tCount } from '@sharetable/shared';
import type { BaseDescription, TableDescription } from '@sharetable/shared';
import { orderedFields } from '../grid/columns.ts';
import type { GridConfig } from '../grid/columns.ts';
import { FieldValue } from './FieldValue.tsx';
import type { FieldValueProps } from './FieldValue.tsx';
import styles from './RecordFields.module.css';

/** Every field that the person can read. Those that the view hides are folded away. */
export function RecordFields({ base, table, shown, ...rest }: { base: BaseDescription; table: TableDescription; shown: GridConfig['fields'] } & Omit<FieldValueProps, 'field' | 'base' | 'table'>) {
  const all = orderedFields(table, shown);
  const hidden = all.filter((one) => one.hidden);
  const draw = (some: typeof all) => some.map(({ field }) => <FieldValue key={field.id} base={base} table={table} field={field} {...rest} />);
  return (
    <div className={styles['fields']}>
      {draw(all.filter((one) => !one.hidden))}
      {hidden.length > 0 && <details><summary>{tCount(hidden.length, '{count} field hidden in this view', '{count} fields hidden in this view')}</summary><div className={styles['fields']}>{draw(hidden)}</div></details>}
    </div>
  );
}
