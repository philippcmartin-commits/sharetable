import { t, tCount } from '@sharetable/shared';
import type { BaseDescription, PlanAnswer, SharingAnswer } from '@sharetable/shared';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import { ByLink } from './Covers.tsx';
import { limitOf, withGroup } from './draft.ts';
import type { Draft } from './draft.ts';
import styles from './Share.module.css';
import { TableLimit } from './TableLimit.tsx';

/** Which client it is, and what this client sees of each table on the pages. */
export function ClientLimits({ draft, answer, groups, sharing, base, isCurrent, onChange }: {
  draft: Draft; /** null: not worked out yet. */ answer: PlanAnswer | null; groups: readonly { id: string; name: string }[]; sharing: SharingAnswer; base: BaseDescription; isCurrent: boolean; onChange: (draft: Draft) => void;
}) {
  return (
    <div className={styles['client']}>
      <p className={styles['note']}>{t('Role and limits belong to a group. Everybody from the same client goes into the same group, and whoever leaves it has nothing left here.')}</p>
      <div className={styles['give']}>
        <Setting label={t('Group of the client')}><Select<string> label={t('Group of the client')} value={draft.groupId} options={[['', t('A new group')], ...groups.map(({ id, name }) => [id, name] as const)]}
          onChange={(groupId) => { onChange(withGroup(draft, groupId, sharing)); }} /></Setting>
        {!draft.groupId && <TextField label={t('Name of the group')} value={draft.groupName} maxLength={120} autoComplete="off" onChange={(groupName) => { onChange({ ...draft, groupName }); }} />}
      </div>
      {answer && answer.members > 0 && (
        <p className={styles['note']}>
          {tCount(answer.members, '{count} person is in this group already.', '{count} people are in this group already.')}{' '}
          {answer.limited > 0 && tCount(answer.limited, '{count} of them will see fewer records than now, in the whole base.', '{count} of them will see fewer records than now, in the whole base.')}
        </p>
      )}
      <h4>{t('What they see of each table')}</h4>
      {answer?.tables.length === 0 && <p>{t('No published page shows a table yet.')}</p>}
      {answer && <ByLink tables={answer.tables} byLink={sharing.byLink} />}
      <ul className={styles['limits']}>
        {answer?.tables.map((table) => (
          <TableLimit key={`${draft.groupId} ${table.tableId}`} table={table} base={base} limit={limitOf(draft, table.tableId)} isCurrent={isCurrent}
            onChange={(limit) => { onChange({ ...draft, limits: { ...draft.limits, [table.tableId]: limit } }); }} />
        ))}
      </ul>
    </div>
  );
}
