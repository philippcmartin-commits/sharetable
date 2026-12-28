import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { coverFields, dateFields, stackFields } from '../boards/fits.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Select } from '../parts/Select.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { createView } from './actions.ts';
import { freeName } from './freeName.ts';
import { may } from './rights.ts';
import { Check, Setting } from './settings/Setting.tsx';
import styles from './Structure.module.css';
import { firstChoices, missingFor, newViewConfig } from './viewConfigs.ts';
import type { NewViewType, ViewChoices } from './viewConfigs.ts';

const TYPES: readonly (readonly [NewViewType, string])[] = [['grid', t('Grid')], ['kanban', t('Board')], ['calendar', t('Calendar')], ['gallery', t('Gallery')], ['timeline', t('Timeline')], ['form', t('Form')]];
/** A new view with what its type can't do without. Everything else is set in the view itself. */
export function NewView({ base, table, onClose }: { base: BaseDescription; table: TableDescription; onClose: () => void }) {
  const mayShare = may(table, 'view.manage');
  const mayOwn = may(table, 'view.personal');
  const [type, setType] = useState<NewViewType>('grid');
  const [typed, setTyped] = useState<string | null>(null);
  const [personal, setPersonal] = useState(!mayShare);
  const [locked, setLocked] = useState(false);
  const [choices, setChoices] = useState<ViewChoices>(() => firstChoices(table, base));
  const [stacks, dates, covers] = [stackFields(table), dateFields(table, base), coverFields(table)];
  // The name follows the type until someone writes one.
  const name = typed ?? freeName(TYPES.find(([id]) => id === type)?.[1] ?? '', table.views.map((view) => view.name));
  const missing = missingFor(type, choices);
  const { busy, submit, error } = useSubmit(async () => {
    const config = newViewConfig(type, choices, table);
    if (!config || !name.trim()) return;
    await createView(base.id, table.id, { name: name.trim(), personal, locked, config: config.type === 'form' ? { ...config, title: name.trim() } : config });
    onClose();
  });
  const pick = (part: keyof ViewChoices, label: string, fields: readonly FieldDescription[], none?: string) => (
    <Setting label={label}>
      <Select<Id<'field'> | ''> label={label} value={choices[part] ?? ''} options={[...(none === undefined ? [] : [['', none] as const]), ...fields.map((field) => [field.id, field.name] as const)]}
        onChange={(id) => { setChoices({ ...choices, [part]: id === '' ? null : id }); }} />
    </Setting>
  );
  return (
    <Dialog title={t('New view of {table}', { table: table.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={missing !== null || !name.trim()}>{t('Create view')}</Button></>}>
      <fieldset className={styles['choices']}>
        <legend>{t('Type')}</legend>
        <div className={styles['types']}>
          {TYPES.map(([id, label]) => <label key={id}><input type="radio" name="type" checked={type === id} onChange={() => { setType(id); }} /><Icon name={id} size={20} />{label}</label>)}
        </div>
      </fieldset>
      <TextField label={t('Name')} value={name} required maxLength={255} autoComplete="off" onChange={setTyped} onFocus={(event) => { event.target.select(); }} />
      {missing && <p role="status">{missing}</p>}
      {type === 'kanban' && !missing && pick('stack', t('Stacks by'), stacks)}
      {(type === 'calendar' || type === 'timeline') && !missing && pick('start', type === 'calendar' ? t('Date') : t('Start|day'), dates)}
      {(type === 'calendar' || type === 'timeline') && !missing && pick('end', t('End|day'), dates, type === 'calendar' ? t('No end, each record is on one day') : undefined)}
      {(type === 'gallery' || type === 'kanban') && !missing && covers.length > 0 && pick('cover', t('Picture on the card'), covers, t('No picture'))}
      {mayShare && mayOwn ? (
        <fieldset className={`${styles['choices']} ${styles['plain']}`}>
          <legend>{t('Who sees it')}</legend>
          <label><input type="radio" name="who" checked={!personal} onChange={() => { setPersonal(false); }} />{t('Everyone who can open the table')}</label>
          <label><input type="radio" name="who" checked={personal} onChange={() => { setPersonal(true); }} />{t('Only you')}</label>
        </fieldset>
      ) : <p className={styles['soft']}>{t('Only you will see this view. Your role doesn\'t allow views for everyone.')}</p>}
      <Check checked={locked} onChange={setLocked} hint={type === 'form' ? t('The form stays as it is until someone unlocks it.') : t('Filter, order and fields stay as they are until someone unlocks it.')}>{t('Lock the view')}</Check>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
