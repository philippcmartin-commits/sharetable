import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Expression, FieldDescription } from '@sharetable/shared';
import { PeoplePicker, RecordPicker } from '../../filter/Pickers.tsx';
import { IconButton } from '../../parts/Button.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { optionsOf } from '../conditions/standIn.ts';
import { takesMany } from '../values/fitting.ts';
import type { Scope } from '../values/scope.ts';
import { ValueField } from '../values/ValueField.tsx';
import { MomentInput } from './MomentInput.tsx';
import styles from './Settings.module.css';

const WITH_PICKER: ReadonlySet<string> = new Set(['singleSelect', 'multiSelect', 'singleUser', 'multiUser', 'link', 'date', 'dateTime', 'checkbox']);
const isDay = (value: unknown): boolean => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
/** Whether the picker of the field can show this value. A name instead of an ID, or a text with values in it, needs the free form. */
function isPicked(value: Expression | null | undefined, field: FieldDescription): boolean {
  if (!value) return true;
  if (value.k !== 'value') return false;
  const all = Array.isArray(value.value) ? value.value : value.value === null ? [] : [value.value];
  const begins = (prefix: string): boolean => all.every((one) => typeof one === 'string' && one.startsWith(prefix) && one.length === 17);
  switch (field.type) {
    case 'singleSelect': case 'multiSelect': return begins('sel');
    case 'singleUser': case 'multiUser': return begins('usr');
    case 'link': return begins('rec');
    case 'checkbox': return all.every((one) => typeof one === 'boolean');
    case 'date': return all.every(isDay);
    case 'dateTime': return all.every((one) => typeof one === 'string' && /T.*Z$/.test(one));
    default: return false;
  }
}
/** The value for one field: chosen from a list where the field has one, or free, with values from the automation in it. */
export function FieldInput({ field, scope, value, onChange }: { field: FieldDescription; scope: Scope & { base: Parameters<typeof RecordPicker>[0]['base'] };
  value: Expression | null | undefined; onChange: (value: Expression | null) => void }) {
  const hasPicker = WITH_PICKER.has(field.type);
  // `written`: the last value from the free form, as text. After an undo another one is there, and the picker shows it by its name.
  const [free, setFree] = useState({ is: !isPicked(value, field), written: JSON.stringify(value ?? null) });
  const isFree = !hasPicker || !isPicked(value, field) || (free.is && (!value || JSON.stringify(value) === free.written));
  if (isFree) {
    return (
      <div className={styles['line']}>
        <ValueField label={field.name} scope={scope} target={{ takes: 'field', field }}
          value={value} long={field.type === 'longText'} placeholder={hasPicker ? t('Text or a value') : t('Empty: clears the field')}
          onChange={(next) => { setFree({ is: true, written: JSON.stringify(next) }); onChange(next); }} />
        {hasPicker && <IconButton icon="down" label={t('Choose {name} from a list instead', { name: field.name })} onClick={() => { setFree({ is: false, written: '' }); if (!isPicked(value, field)) onChange(null); }} />}
      </div>
    );
  }
  return (
    <div className={styles['line']}>
      <Picker field={field} scope={scope} value={value?.k === 'value' ? value.value : null} onChange={(next) => { onChange(next === null ? null : { k: 'value', value: next }); }} />
      <IconButton icon="bolt" label={t('Use a value from the automation for {name}', { name: field.name })} onClick={() => { setFree({ is: true, written: 'null' }); onChange(null); }} />
    </div>
  );
}
type Fixed = Extract<Expression, { k: 'value' }>['value'];
function Picker({ field, scope: { base }, value, onChange }: { field: FieldDescription; scope: Parameters<typeof FieldInput>[0]['scope']; value: Fixed; onChange: (value: Fixed) => void }) {
  const many = takesMany(field);
  const ids = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
  const pick = (next: readonly string[]): void => { onChange(next.length === 0 ? null : many ? [...next] : next.at(-1) ?? null); };
  switch (field.type) {
    case 'singleSelect': case 'multiSelect': return <ChoiceList label={field.name} many={many} chosen={ids}
      choices={optionsOf(field.id, { base }).map(({ id, name, color }) => ({ id, name, hue: color }))} onChange={pick} />;
    case 'singleUser': case 'multiUser': return <PeoplePicker baseId={base.id} many={many} value={many ? ids : ids[0]} mayUseMe={false}
      onChange={(next) => { pick(Array.isArray(next) ? next : typeof next === 'string' ? [next] : []); }} />;
    case 'link': return <RecordPicker base={base} tableId={field.options.tableId} many={many} chosen={ids} onChange={pick} />;
    case 'checkbox': return <Select label={field.name} value={value === true ? 'yes' : value === false ? 'no' : ''} options={[['', t('Choose')], ['yes', 'checked'], ['no', t('not checked')]]}
      onChange={(next) => { onChange(next === '' ? null : next === 'yes'); }} />;
    case 'date': return <input type="date" aria-label={field.name} className={styles['input']} value={typeof value === 'string' ? value : ''}
      onChange={({ target }) => { onChange(target.value || null); }} />;
    case 'dateTime': return <MomentInput label={field.name} value={typeof value === 'string' ? value : null} timeZone={field.options.timeZone ?? base.timeZone} onChange={onChange} />;
    default: return null;
  }
}
