import { t } from '@sharetable/shared';
import type { BaseDescription, Id, TableDescription } from '@sharetable/shared';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import { Ways } from '../making/Ways.tsx';

/** Where a new link leads: to a table that is there, or to one that is made with it. */
export interface TableDraft { isNew: boolean; tableId: Id<'table'> | null; name: string }
export const chosenTable = (base: BaseDescription, { isNew, tableId }: TableDraft): TableDescription | null => (isNew ? null : base.tables.find(({ id }) => id === tableId) ?? null);
export const isChosen = (base: BaseDescription, draft: TableDraft): boolean => (draft.isNew ? draft.name.trim() !== '' : chosenTable(base, draft) !== null);

interface Props { tables: readonly TableDescription[]; own: Id<'table'>; draft: TableDraft; onChange: (draft: TableDraft) => void; error: string | null | undefined }
export function TableChoice({ tables, own, draft, onChange, error }: Props) {
  const choices = tables.map(({ id, name }): [Id<'table'> | '', string] => [id, id === own ? t('{name} (this table)', { name }) : name]);
  return (
    <>
      <Ways label={t('Where the link leads')} value={draft.isNew ? 'new' : 'here'} onChange={(way) => { onChange({ ...draft, isNew: way === 'new' }); }} ways={[
        ['here', t('To a table that is here already'), t('The first field of that table names its records.')],
        ['new', t('To a new table'), t('It begins with one field, "{name}". You can add others later.', { name: t('Name') })],
      ]} />
      {draft.isNew ? <TextField label={t('Name of the new table')} value={draft.name} required maxLength={255} autoComplete="off" error={error} onChange={(name) => { onChange({ ...draft, name }); }} /> : (
        <Setting label={t('Table')}>
          <Select<Id<'table'> | ''> label={t('Table')} value={draft.tableId ?? ''} options={draft.tableId ? choices : [['', t('Choose a table')], ...choices]} onChange={(id) => { if (id !== '') onChange({ ...draft, tableId: id }); }} />
        </Setting>
      )}
    </>
  );
}
