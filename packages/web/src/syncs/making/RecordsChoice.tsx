import { useMemo } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, TableDescription } from '@sharetable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import type { Offered, SyncDraft } from './draft.ts';
import { Ways } from './Ways.tsx';
import styles from './Making.module.css';

interface Props { base: BaseDescription; table: TableDescription; fields: readonly Offered[]; draft: SyncDraft; onChange: (draft: SyncDraft) => void }
/** Every record of the source, or only those that match. */
export function RecordsChoice({ base, table, fields, draft, onChange }: Props) {
  // Whoever doesn't see all of a field can't choose by it either: the server would refuse it.
  const open = useMemo(() => ({ ...table, fields: table.fields.filter(({ id }) => fields.some((field) => field.id === id && field.mayTake)) }), [table, fields]);
  return (
    <div className={styles['part']}>
      {draft.which === null && <p className={styles['notice']}>{t('The conditions so far use a field that is gone. Choose anew which records come along.')}</p>}
      <Ways label={t('Records that come along')} value={draft.which} onChange={(which) => { onChange({ ...draft, which }); }} ways={[
        ['all', t('All records'), t('Those that are added later come along too.')],
        ['some', t('Only records that match conditions'), t('A record that matches later appears in the copy. One that no longer matches leaves it.')],
      ]} />
      {draft.which === 'some' && <FilterEditor base={base} table={open} mayUseMe={false} filter={draft.conditions} none={t('No conditions yet.')} onChange={(conditions) => { onChange({ ...draft, conditions }); }} />}
    </div>
  );
}
