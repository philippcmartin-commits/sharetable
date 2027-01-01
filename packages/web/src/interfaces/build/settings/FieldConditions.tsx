import { t } from '@toastable/shared';
import type { FieldDescription, TableDescription } from '@toastable/shared';
import { ShowIf, withShowIf } from '../../../filter/ShowIf.tsx';
import { useBuilding } from '../building.ts';
import { Conditions } from './Conditions.tsx';
import styles from './Fields.module.css';
import type { Listed, ListedChange } from './fieldSettings.ts';

interface Props { field: FieldDescription; listed: Listed; onListed: (changes: ListedChange, topic?: string) => void }
/** "Show only if" for one field. `table`: whose fields the conditions are about. */
export function ShownOnlyIf({ field, listed, table, onListed }: Props & { table: TableDescription }) {
  const { base } = useBuilding();
  return (
    <ShowIf name={field.name} showIf={listed.showIf}>
      <Conditions base={base} table={table} mayUseMe={false} filter={listed.showIf ?? null} none={t('It is always shown.')}
        onChange={(showIf) => { onListed((now) => withShowIf(now, showIf), `showing ${field.id}` /* no text */); }} />
    </ShowIf>
  );
}
/** Which records a link field offers to whoever may change it. Nothing for other fields. */
export function OfferedRecords({ field, listed, onListed }: Props) {
  const { base } = useBuilding();
  const linked = field.type === 'link' ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  return linked && listed.shown && listed.editable && (
    <div className={styles['choices']}>
      <strong>{t('Records of {table} that can be chosen', { table: linked.name })}</strong>
      <Conditions base={base} table={linked} filter={listed.linkChoices} none={t('None yet. Add a condition that says which ones. Readers can search all that fit.')}
        onChange={(linkChoices) => { onListed({ linkChoices }, `choices ${field.id}` /* no text */); }} />
    </div>
  );
}
