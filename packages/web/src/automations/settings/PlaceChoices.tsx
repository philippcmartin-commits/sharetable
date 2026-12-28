import { asksForUser, t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, TableDescription, ViewDescription } from '@sharetable/shared';
import { Select } from '../../parts/Select.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';

type What = 'table' | 'view' | 'form' | 'field';
const WORDS: Readonly<Record<What, { choose: string; deleted: string; gone: string }>> = {
  table: { choose: t('Choose a table'), deleted: t('Deleted table'), gone: t('This table was deleted or can\'t be used here. Choose another one.') },
  view: { choose: t('Choose a view'), deleted: t('Deleted view'), gone: t('This view was deleted or can\'t be used here. Choose another one.') },
  form: { choose: t('Choose a form'), deleted: t('Deleted form'), gone: t('This form was deleted or can\'t be used here. Choose another one.') },
  field: { choose: t('Choose a field'), deleted: t('Deleted field'), gone: t('This field was deleted or can\'t be used here. Choose another one.') },
};
/** One thing by its name. One that was deleted is shown as such, so nobody takes the first in the list for what is chosen. */
function Choice<T extends string>({ label, what, value, all, onChange, hint }: { label: string; what: What; value: T | null | undefined; all: readonly { id: T; name: string }[];
  onChange: (id: T) => void; hint?: string }) {
  const isGone = value != null && !all.some(({ id }) => id === value);
  return (
    <Setting label={label} hint={isGone ? WORDS[what].gone : hint}>
      <Select<string> label={label} value={value ?? ''} onChange={(id) => { if (id) onChange(id as T); }}
        options={[...(value == null ? [['', WORDS[what].choose] as const] : []), ...(isGone ? [[value, WORDS[what].deleted] as const] : []), ...all.map(({ id, name }) => [id, name] as const)]} />
    </Setting>
  );
}
export const TableChoice = ({ base, value, onChange, label = t('Table') }: { base: BaseDescription; value: Id<'table'> | null | undefined; onChange: (id: Id<'table'>) => void; label?: string }) => (
  <Choice label={label} what="table" value={value} all={base.tables} onChange={onChange} />
);
/** Personal views and those that ask who is looking are left out: an automation runs for nobody in particular. */
const isForNobody = ({ personal, config }: ViewDescription): boolean => !personal && !(config && config.type !== 'form' && config.filter && asksForUser(config.filter));
export const ViewChoice = ({ table, value, kind = 'view', onChange }: { table: TableDescription; value: Id<'view'> | null | undefined; kind?: 'view' | 'form';
  onChange: (id: Id<'view'>) => void }) => {
  const all = table.views.filter((view) => isForNobody(view) && (view.config?.type === 'form') === (kind === 'form'));
  return <Choice label={kind === 'form' ? t('Form') : t('View')} what={kind} value={value} all={all}
    onChange={onChange} {...(all.length === 0 ? { hint: kind === 'form' ? t('This table has no form yet. Add one as a view of the table.')
      : t('This table has no shared view. Views that ask who is looking at them can\'t be used.') } : {})} />;
};
export const FieldChoice = ({ table, value, onChange, label = t('Field') }: { table: TableDescription; value: Id<'field'> | null | undefined; onChange: (field: FieldDescription) => void;
  label?: string }) => {
  const fields = table.fields.filter(({ type }) => type !== 'button');
  return <Choice label={label} what="field" value={value} all={fields} onChange={(id) => { const field = fields.find((one) => one.id === id); if (field) onChange(field); }} />;
};
export const tableOf = (base: BaseDescription, id: Id<'table'> | null | undefined): TableDescription | null => base.tables.find((table) => table.id === id) ?? null;
