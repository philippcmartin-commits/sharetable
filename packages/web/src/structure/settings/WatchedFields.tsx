import { READ_ONLY_TYPES, t } from '@sharetable/shared';
import type { Id, TableDescription } from '@sharetable/shared';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { Setting } from './Setting.tsx';

/** Which changes of a record count. null: all of them. Fields that nobody fills in are never changed by a person, so they aren't offered. */
export function WatchedFields({ table, watched, onChange }: { table: TableDescription; watched: Id<'field'>[] | null; onChange: (watched: Id<'field'>[] | null) => void }) {
  const usable = table.fields.filter(({ type, id }) => !READ_ONLY_TYPES.has(type) || watched?.includes(id));
  return (
    <>
      <Setting label={t('Counts changes of')}>
        <Select label={t('Counts changes of')} value={watched ? 'some' : 'all'} options={[['all', t('Any field')], ['some', t('Only these fields')]]}
          onChange={(which) => { onChange(which === 'all' ? null : []); }} />
      </Setting>
      {watched && (
        <Setting label={t('Fields')} plain>
          <ChoiceList label={t('Fields')} many chosen={watched} choices={usable.map(({ id, name }) => ({ id, name }))}
            onChange={(ids) => { onChange(usable.flatMap(({ id }) => (ids.includes(id) ? [id] : []))); }} />
        </Setting>
      )}
    </>
  );
}
