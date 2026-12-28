import { t } from '@sharetable/shared';
import type { FieldDescription, Id } from '@sharetable/shared';
import { fieldIn } from '../../fields/look.ts';
import { Select } from '../../parts/Select.tsx';
import type { Around, OptionsOf } from '../field/fieldDraft.ts';
import { freeName } from '../freeName.ts';
import { may } from '../rights.ts';
import { Check, Setting } from './Setting.tsx';

type Options = OptionsOf<'link'>;
/** Which table, how many records, and the field on the other side. */
export function LinkSettings({ base, table, saved, options, onChange }: Around & { saved: FieldDescription | null; options: Options; onChange: (options: Options) => void }) {
  const tables = base.tables.filter((one) => one.id === table.id || one.permissions.includes('record.read'));
  const mayAdd = (id: Id<'table'> | null): boolean => { const other = base.tables.find((one) => one.id === id); return other !== undefined && may(other, 'schema.manage'); };
  const other = base.tables.find(({ id }) => id === options.tableId);
  const before = saved?.type === 'link' && saved.options.tableId === options.tableId ? saved : null;
  const reverse = before?.options.reverseFieldId ? fieldIn(base, before.options.reverseFieldId) : null;
  const choices: [Id<'table'> | '', string][] = tables.map(({ id, name }) => [id, id === table.id ? t('{name} (this table)', { name }) : name]);
  return (
    <>
      <Setting label={t('Table')}>
        <Select<Id<'table'> | ''> label={t('Table')} value={options.tableId ?? ''} options={options.tableId ? choices : [['', t('Choose a table')], ...choices]}
          onChange={(id) => { if (id !== '') onChange({ ...options, tableId: id, withReverse: mayAdd(id) }); }} />
      </Setting>
      <Setting label={t('Each record links to')}>
        <Select label={t('Each record links to')} value={options.single ? 'one' : 'many'} options={[['many', t('Any number of records')], ['one', t('One record at most')]]}
          onChange={(many) => { onChange({ ...options, single: many === 'one' }); }} />
      </Setting>
      {before && <p>{reverse ? (other ? t('The field "{name}" in {table} shows the same links from the other side.', { name: reverse.name, table: other.name })
        : t('The field "{name}" in the other table shows the same links from the other side.', { name: reverse.name })) : t('There is no field on the other side. That can only be chosen when a link is made.')}</p>}
      {!before && other && (
        <Check checked={options.withReverse} disabled={!mayAdd(other.id)} onChange={(withReverse) => { onChange({ ...options, withReverse }); }}
          hint={mayAdd(other.id) ? t('It will be called "{name}" and shows the same links from the other side. You can rename it there.', { name: freeName(table.name, other.fields.map(({ name }) => name)) })
            : t('You can\'t change the fields of that table.')}>
          {other.id === table.id ? t('Add a second field for the other direction') : t('Add a field to {table} as well', { table: other.name })}
        </Check>
      )}
    </>
  );
}
