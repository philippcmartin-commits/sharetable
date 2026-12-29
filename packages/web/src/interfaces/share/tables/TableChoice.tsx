import { t, tCount } from '@toastable/shared';
import type { Id, TableDescription } from '@toastable/shared';
import { Select } from '../../../parts/Select.tsx';
import { fieldsOf, viewsOf, withField, withView } from './draft.ts';
import type { TableDraft } from './draft.ts';
import links from '../links/Links.module.css';
import styles from './Tables.module.css';

const ALL = 'all'; // no text
/** What of one table goes out: whether it does, which view, which fields. */
export function TableChoice({ table, draft, ruled, isAlone, error, onChange }: {
  table: TableDescription; draft: TableDraft; /** Fields that a rule hides from somebody. */ ruled: readonly Id<'field'>[]; /** It is the only table there is to choose. */ isAlone: boolean;
  error: string | null; onChange: (draft: TableDraft) => void;
}) {
  const fields = fieldsOf(table);
  const isRuled = fields.some(({ id }) => ruled.includes(id));
  const views = [[ALL, t('All records')] as const, ...viewsOf(table).map(({ id, name }) => [id, t('Only those in the view “{view}”', { view: name })] as const)];
  const choices = (
    <>
      <label className={styles['view']}><span>{t('Records')}</span>
        <Select<string> label={t('Records of {table}', { table: table.name })} value={draft.viewId ?? ALL} options={views}
          onChange={(id) => { onChange(withView(draft, table, id === ALL ? null : id as Id<'view'>, ruled)); }} />
      </label>
      {error !== null && <p role="alert" className={links['notice']}>{error}</p>}
      <details open={isAlone}>
        <summary>{tCount(fields.length, '{chosen} of {count} field', '{chosen} of {count} fields', { chosen: draft.fields.length })}</summary>
        {isRuled && <p className={links['soft']}>{t('Some fields are hidden from certain people by a rule. They are left out until you tick them.')}</p>}
        <div className={styles['fields']}>
          {fields.map(({ id, name }) => (
            <label key={id} className={links['check']}><input type="checkbox" checked={draft.fields.includes(id)} onChange={({ target }) => { onChange(withField(draft, table, id, target.checked)); }} />
              <span>{ruled.includes(id) ? t('{field} (hidden by a rule)', { field: name }) : name}</span></label>
          ))}
        </div>
      </details>
      {draft.fields.length === 0 && <p className={links['notice']}>{t('Choose at least one field.')}</p>}
    </>
  );
  if (isAlone) return <div className={styles['table']}>{choices}</div>;
  return (
    <div role="group" aria-label={table.name} className={styles['table']}>
      <label className={links['check']}><input type="checkbox" checked={draft.isChosen} onChange={({ target }) => { onChange({ ...draft, isChosen: target.checked }); }} /><strong>{table.name}</strong></label>
      {draft.isChosen && choices}
    </div>
  );
}
