import { t } from '@sharetable/shared';
import type { FieldDescription, TableDescription } from '@sharetable/shared';
import { FIELD_ICONS, isWritable } from '../../fields/fieldTypes.ts';
import { IconButton } from '../../parts/Button.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { Select } from '../../parts/Select.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import type { Scope } from '../values/scope.ts';
import { FieldInput } from './FieldInput.tsx';
import { CLEARED, isAdding, isCleared, mayAdd, valueOf, withAdding, withValue, withoutField } from './writes.ts';
import type { Writes } from './writes.ts';
import styles from './Settings.module.css';

/** The fields that a step writes, in the order of the table. Every other field stays as it is. */
export function FieldWrites({ table, scope, writes, mayAddTo, onChange }: {
  table: TableDescription; scope: Parameters<typeof FieldInput>[0]['scope'] & Scope; writes: Writes; /** "Add to what is there" needs something that is there. */ mayAddTo: boolean;
    onChange: (writes: Writes, topic: string) => void;
}) {
  const writable = table.fields.filter((field) => isWritable(field));
  const chosen = table.fields.filter(({ id }) => writes[id] !== undefined);
  const gone = Object.keys(writes).filter((id) => !table.fields.some((field) => field.id === id));
  const left = writable.filter(({ id }) => writes[id] === undefined);
  return (
    <section className={styles['section']} aria-label={t('Fields')}>
      <h3>{t('Fields')}</h3>
      {chosen.length === 0 && gone.length === 0 && <p className={styles['note']}>{t('Choose the fields this step fills in. All others stay as they are.')}</p>}
      {chosen.map((field) => <OneField key={field.id} field={field} scope={scope} writes={writes} mayAddTo={mayAddTo} onChange={onChange} />)}
      {gone.map((id) => (
        <div key={id} className={styles['trouble']}><p>{t('This step fills in a field that was deleted.')}</p><IconButton icon="trash" label={t('Remove the deleted field')}
          onClick={() => { onChange(withoutField(writes, id), id); }} /></div>
      ))}
      {left.length > 0 && <Setting plain label={t('Another field')}><ChoiceList label={t('Another field')} many={false} chosen={[]} choices={left.map(({ id, name }) => ({ id, name }))}
        onChange={([id]) => { if (id) onChange({ ...writes, [id]: CLEARED }, id); }} /></Setting>}
    </section>
  );
}
function OneField({ field, scope, writes, mayAddTo, onChange }: { field: FieldDescription } & Pick<Parameters<typeof FieldWrites>[0], 'scope' | 'writes' | 'mayAddTo' | 'onChange'>) {
  const write = writes[field.id] ?? CLEARED;
  const value = valueOf(write);
  return (
    <div className={styles['write']} role="group" aria-label={field.name}>
      <div className={styles['name']}>
        <Icon name={FIELD_ICONS[field.type]} size={14} /><span>{field.name}</span>
        {mayAddTo && (mayAdd(field) || isAdding(write)) && <Select label={t('What happens to what is in {name}', { name: field.name })} value={isAdding(write) ? 'add' : 'replace'}
          options={[['replace', t('Replace what is there')], ['add', t('Add to what is there')]]}
          onChange={(how) => { onChange(withAdding(writes, field.id, how === 'add'), field.id); }} />}
        <IconButton icon="cross" label={t('Leave {name} as it is', { name: field.name })} onClick={() => { onChange(withoutField(writes, field.id), field.id); }} />
      </div>
      <FieldInput field={field} scope={scope} value={isCleared(write) ? null : value} onChange={(next) => { onChange(withValue(writes, field.id, next), field.id); }} />
      {isCleared(write) && <p className={styles['note']}>{isAdding(write) ? t('Nothing is added yet.') : t('Without a value this empties the field.')}</p>}
    </div>
  );
}
