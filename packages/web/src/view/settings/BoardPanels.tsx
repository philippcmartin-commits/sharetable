import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { coverFields, dateFields, stackFields } from '../../boards/fits.ts';
import { Select } from '../../parts/Select.tsx';
import type { ListConfig } from '../../table/viewConfig.ts';
import styles from './Settings.module.css';

type Of<T extends ListConfig['type']> = Extract<ListConfig, { type: T }>;
interface Props<C> { base: BaseDescription; table: TableDescription; config: C; onChange: (changes: Partial<C>) => void }
type FieldId = Id<'field'>;
/** `none`: what it is called when there is no field. Left out: one is needed. */
function Choice({ label, fields, value, none, onChange }: { label: string; fields: readonly FieldDescription[]; value: FieldId | null; none?: string; onChange: (id: FieldId | null) => void }) {
  const isKnown = value === null || fields.some(({ id }) => id === value);
  const options: [FieldId | '', string][] = fields.map(({ id, name }) => [id, name]);
  if (!isKnown) options.unshift([value, t('Choose a field')]);
  if (none !== undefined) options.unshift(['', none]);
  return <label className={styles['choice']}><span>{label}</span><Select<FieldId | ''> label={label} value={value ?? ''} options={options} onChange={(id) => { onChange(id || null); }} /></label>;
}
/** Which field makes the stacks. */
export function StackPanel({ table, config, onChange }: Omit<Props<Of<'kanban'>>, 'base'>) {
  const fields = stackFields(table);
  return (
    <div className={styles['order']}>
      <Choice label={t('One stack for each value of')} fields={fields} value={config.stackFieldId} onChange={(id) => { if (id) onChange({ stackFieldId: id }); }} />
      {fields.length === 0 && <p>{t('This needs a field with a single choice, a person, or a link to one record.')}</p>}
    </div>
  );
}
/** Which files are shown as a picture on the cards. */
export function CoverPanel({ table, config, onChange }: Omit<Props<Of<'kanban' | 'gallery'>>, 'base'>) {
  const fields = coverFields(table);
  return (
    <div className={styles['order']}>
      <Choice label={t('First picture of')} none={t('No cover')} fields={fields} value={config.coverFieldId} onChange={(id) => { onChange({ coverFieldId: id }); }} />
      {fields.length === 0 && <p>{t('Covers need a field with files.')}</p>}
    </div>
  );
}
/** From when to when a record lasts. */
export function DatesPanel({ base, table, config, onChange }: Props<Of<'calendar' | 'timeline'>>) {
  const fields = dateFields(table, base);
  return (
    <div className={styles['order']}>
      <Choice label={t('Start|date')} fields={fields} value={config.startFieldId} onChange={(id) => { if (id) onChange({ startFieldId: id }); }} />
      {config.type === 'calendar'
        ? <Choice label={t('End|date')} none={t('No end, one day each')} fields={fields} value={config.endFieldId} onChange={(id) => { onChange({ endFieldId: id } as Partial<typeof config>); }} />
        : <Choice label={t('End|date')} fields={fields} value={config.endFieldId} onChange={(id) => { if (id) onChange({ endFieldId: id }); }} />}
      {fields.length === 0 && <p>{t('This needs a field with dates.')}</p>}
    </div>
  );
}
