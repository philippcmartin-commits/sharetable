import { use, useEffect, useRef, useState } from 'react';
import { t, takesDefault, takesMaker, takesNow } from '@sharetable/shared';
import type { BaseDescription, FieldDefault, FieldDescription } from '@sharetable/shared';
import { FilterFormContext } from '../../filter/filterForm.ts';
import { ValueChoice } from '../../forms/build/ValueChoice.tsx';
import { Button } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import type { FieldDraft } from '../field/fieldDraft.ts';
import styles from './Settings.module.css';

type Kind = 'none' | FieldDefault['is'];
interface Props { base: BaseDescription; /** The field as it is, null for a new one. */ saved: FieldDescription | null; draft: FieldDraft; error: string | null; onChange: (next: FieldDefault | null) => void }

/** What new records begin with in this field. Nothing for a type without one, or if this person can't edit the field. */
export function DefaultValue({ base, saved, draft, error, onChange }: Props) {
  if (!takesDefault(draft.type) || (saved && saved.access !== 'editable')) return null;
  return (
    <section className={styles['default']} aria-label={t('Default value')}>
      {draft.default === undefined ? (
        <>
          <span className={styles['label']}>{t('Default value')}</span>
          <p>{t('The field has one. It is taken over if it fits the new type; otherwise you are told before anything is saved.')}</p>
          <Button look="quiet" onClick={() => { onChange(null); }}>{t('Choose another')}</Button>
        </>
      ) : <Chosen {...{ base, saved, draft, onChange }} chosen={draft.default} />}
      {error && <p role="alert" className={styles['bad']}>{error}</p>}
    </section>
  );
}

function Chosen({ base, saved, draft, chosen, onChange }: Omit<Props, 'error'> & { chosen: FieldDefault | null }) {
  const field = { id: saved?.id ?? 'new', tableId: saved?.tableId ?? '', name: spoken(draft, chosen), description: '', type: draft.type, options: draft.options, access: 'editable', revision: '' } as unknown as FieldDescription;
  const kinds = kindsOf(draft.type);
  const kind: Kind = chosen?.is ?? 'none';
  return (
    <>
      {kinds ? (
        <>
          <span className={styles['label']}>{t('Default value')}</span>
          <Select<Kind> label={t('Default value')} value={kind} options={kinds} onChange={(is) => { onChange(is === 'none' ? null : is === 'value' ? { is, value: null } : { is }); }} />
        </>
      ) : <label className={styles['label']} htmlFor={`value-${field.id}`}>{t('Default value')}</label>}
      {(!kinds || kind === 'value') && <Fixed base={base} field={field} value={chosen?.is === 'value' ? chosen.value ?? undefined : undefined}
        onChange={(value) => { onChange(value === undefined ? (kinds ? { is: 'value', value: null } : null) : { is: 'value', value }); }} />}
      <p>{t('New records begin with it, unless something else is chosen for them. Records that are there stay as they are.')}</p>
    </>
  );
}
/** The list of options only reads out this name and that it can be changed, so what is chosen stands in it. */
function spoken({ type, options }: FieldDraft, chosen: FieldDefault | null): string {
  const ids = chosen?.is === 'value' ? [chosen.value ?? []].flat() : [];
  const names = type === 'singleSelect' || type === 'multiSelect' ? options.options.filter(({ id }) => ids.includes(id)).map(({ name }) => name) : [];
  return names.length > 0 ? t('Default value: {names}', { names: names.join(', ') }) : t('Default value');
}
/** null: only a value can be chosen, and none is none. */
function kindsOf(type: FieldDraft['type']): (readonly [Kind, string])[] | null {
  if (takesNow(type)) return type === 'date' ? [['none', t('None|default value')], ['now', t('The day the record is made')], ['value', t('Always the same day')]]
    : [['none', t('None|default value')], ['now', t('The moment the record is made')], ['value', t('Always the same moment')]];
  if (takesMaker(type)) return [['none', t('Nobody')], ['maker', t('Whoever makes the record')], ['value', type === 'singleUser' ? t('Always the same person') : t('Always the same people')]];
  return null;
}

/** What can't be read holds up the field, like a half-written condition. Otherwise the value from before would be saved. */
function Fixed({ base, field, value, onChange }: { base: BaseDescription; field: FieldDescription; value: unknown; onChange: (value: unknown) => void }) {
  const form = use(FilterFormContext);
  const place = useRef<HTMLDivElement>(null);
  const [isWrong, setWrong] = useState(false);
  useEffect(() => form?.add(() => {
    if (isWrong) place.current?.querySelector<HTMLElement>('input, textarea')?.focus();
    return !isWrong;
  }), [form, isWrong]);
  return <div ref={place} className={styles['wide']}><ValueChoice label={t('Default value')} base={base} field={field} value={value} onChange={onChange} onProblem={(problem) => { setWrong(problem !== null); }} /></div>;
}
