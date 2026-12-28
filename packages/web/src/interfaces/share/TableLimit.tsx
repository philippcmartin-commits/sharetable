import { t } from '@sharetable/shared';
import type { BaseDescription, CoveredTable } from '@sharetable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { Select } from '../../parts/Select.tsx';
import { Totals, tableName } from './Covers.tsx';
import { choicesOf } from './draft.ts';
import type { Choice, Limit } from './draft.ts';
import styles from './Share.module.css';

const CHOICES: Readonly<Record<Choice, string>> = { '': t('Choose what they see'), some: t('Only records where …'), none: t('No records'), all: t('All records') };

/** What somebody sees of one table, and the choice to limit it. `isCurrent`: the table is worked out with this limit. `why`: why no rule can be made here. */
export function TableLimit({ table, base, limit, isCurrent, why, onChange }: { table: CoveredTable; base: BaseDescription; limit: Limit; isCurrent: boolean; why?: string; onChange: (limit: Limit) => void }) {
  const [name, choices, described] = [tableName(table), choicesOf(table), base.tables.find(({ id }) => id === table.tableId)];
  const isOpenAnyway = isCurrent && table.sees === 'all' && (limit.sees === 'none' || (limit.sees === 'some' && limit.filter !== null));
  return (
    <li>
      <div className={styles['row']}>
        <span><strong>{name}</strong>{table.as === 'names' && <small>{t('Only the names of its records, where others link to them')}</small>}</span>
        {choices.length > 0 ? <Select<Choice> label={t('What they see of {table}', { table: name })} value={limit.sees} options={choices.map((one) => [one, CHOICES[one]] as const)} onChange={(sees) => { onChange({ ...limit, sees }); }} />
          : <span>{table.sees === 'some' ? t('Only what a rule lets through') : t('No records')}</span>}
      </div>
      {table.fixed && table.sees === 'all' && <p className={styles['warn']}>{why ?? t('This table is open, and its rule can’t be set here. It stands on the page “Access” of the base.')}</p>}
      {limit.sees === 'some' && described && !table.fixed && (
        <FilterEditor base={base} table={described} filter={limit.filter} mayUseMe none={t('No condition yet.')} onChange={(filter) => { onChange({ ...limit, filter }); }} />
      )}
      {limit.sees === 'all' && <p className={styles['warn']}>
        {table.as === 'names' ? t('They see the names of all its records where others link to them, also those of other clients.') : t('They see every record that the pages show, also those of other clients.')}
      </p>}
      {isOpenAnyway && <p className={styles['warn']}>{t('This limit does nothing: another rule, for example one for everyone, lets all records of this table through.')}</p>}
      <Totals table={table} />
    </li>
  );
}
