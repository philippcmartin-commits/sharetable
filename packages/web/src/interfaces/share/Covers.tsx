import { list, t } from '@sharetable/shared';
import type { CoveredTable, Id } from '@sharetable/shared';
import styles from './Share.module.css';

export const tableName = ({ name }: CoveredTable): string => name ?? t('A table that you can’t see yourself');
/** What is easily taken for limited and isn't. */
export function Totals({ table: { totals } }: { table: CoveredTable }) {
  return totals.length > 0 && <p className={styles['warn']}>{t('Worked out from all records, also from those that they don’t see: {names}. Take these fields off the pages if nobody may know the result.', { names: list(totals) })}</p>;
}
function seesText({ sees, as }: CoveredTable): string {
  if (as === 'names') return sees === 'all' ? t('the names of all records, where others link to them') : sees === 'some' ? t('only the names of those that match its rule') : t('no names');
  return sees === 'all' ? t('all records, without a limit') : sees === 'some' ? t('only the records that match its rule') : t('no records');
}
/** What the limits of a group don't reach. `byLink`: tables that everybody with a link sees something of. */
export function ByLink({ tables, byLink }: { tables: readonly CoveredTable[]; byLink: readonly Id<'table'>[] }) {
  const names = tables.filter(({ tableId, name }) => name !== null && byLink.includes(tableId)).map(tableName);
  return names.length > 0 && <p className={styles['warn']}>{t('A link to these pages shows {tables} to everybody who has it. It knows no groups, so a limit doesn’t count there.', { tables: list(names) })}</p>;
}
/** For a group that has the interface: what its members see of each table through it. */
export const Covers = ({ tables }: { tables: readonly CoveredTable[] }) => (
  <ul className={styles['covers']}>
    {tables.map((table) => (
      <li key={table.tableId} data-open={table.sees === 'all'}><strong>{tableName(table)}</strong>: {seesText(table)}<Totals table={table} /></li>
    ))}
  </ul>
);
