import { useState } from 'react';
import { NAMING_TYPES, t } from '@sharetable/shared';
import type { BaseDescription, Id, TableDescription } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { NameDialog } from '../parts/NameDialog.tsx';
import { Select } from '../parts/Select.tsx';
import { Labelled, TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { basePlace, goTo } from '../state/place.ts';
import { loadBase } from '../state/places.ts';
import { removeTable } from './actions.ts';
import { Notices } from './field/LossReview.tsx';
import { newOption } from './settings/optionList.ts';
import { Setting } from './settings/Setting.tsx';
import { Uses, useUses } from './Uses.tsx';
import styles from './Structure.module.css';

interface Props { base: BaseDescription; table: TableDescription; onClose: () => void }
const firstFields = () => [
  { name: t('Name'), type: 'text' as const, options: {} }, { name: t('Notes'), type: 'longText' as const, options: { rich: false } },
  { name: t('Status'), type: 'singleSelect' as const, options: { options: [t('To do'), t('In progress'), t('Done|state')].map((name, index) =>
    ({ ...newOption(index, name), color: ['blue', 'yellow', 'green'][index] ?? 'gray' })) } },
];
export function NewTable({ base, onClose }: Omit<Props, 'table'>) {
  const save = async (name: string): Promise<void> => {
    const { id } = await call('createTable', { params: { baseId: base.id }, body: { name, fields: firstFields() } });
    await loadBase();
    goTo(basePlace(base.id, { tableId: id }));
  };
  return <NameDialog title={t('New table')} onSave={save} onClose={onClose}><p className={styles['soft']}>{t('It begins with the fields Name, Notes and Status. You can change or delete them.')}</p></NameDialog>;
}

/** Name, description and which field names the records. */
export function TableSettings({ base, table, onClose }: Props) {
  const [name, setName] = useState(table.name);
  const [description, setDescription] = useState(table.description);
  const [primary, setPrimary] = useState(table.primaryFieldId);
  const [warnings, setWarnings] = useState<string[] | null>(null);
  const usable = table.fields.filter(({ id, type }) => NAMING_TYPES.has(type) || id === table.primaryFieldId);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (warnings) { onClose(); return; }
    const changes = { ...(name.trim() === table.name ? {} : { name: name.trim() }), ...(description === table.description ? {} : { description }),
      ...(primary === null || primary === table.primaryFieldId ? {} : { primaryFieldId: primary }) };
    if (Object.keys(changes).length === 0) { onClose(); return; }
    const answer = await call('updateTable', { params: { baseId: base.id, tableId: table.id }, body: changes });
    await loadBase();
    if (answer.warnings.length > 0) setWarnings(answer.warnings); else onClose();
  });
  if (warnings) return <Dialog title={t('The table is changed')} onClose={onClose} onSubmit={submit} actions={<Button look="main" type="submit" autoFocus>{t('Understood')}</Button>}><Notices
    warnings={warnings} /></Dialog>;
  return (
    <Dialog title={t('Change "{name}"', { name: table.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{t('Save')}</Button></>}>
      <TextField label={t('Name')} value={name} required autoFocus maxLength={255} autoComplete="off" error={errorAt('name')} onChange={setName} />
      <Labelled label={t('Description')}>
        {(ids) => <textarea {...ids} className={styles['text']} rows={3} maxLength={5000} value={description} onChange={({ target }) => { setDescription(target.value); }} />}
      </Labelled>
      {primary && (
        <Setting label={t('Field that names the records')} hint={t('Links in other tables show it. It is always the first column, and only fields with a text of their own can do it.')}>
          <Select<Id<'field'>> label={t('Field that names the records')} value={primary} options={usable.map((field) => [field.id, field.name])} onChange={setPrimary} />
        </Setting>
      )}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
export function DeleteTable({ base, table, onClose }: Props) {
  const { warnings, isKnown } = useUses(base.id, table.id);
  const { busy, submit, error } = useSubmit(async () => { await removeTable(base.id, table); onClose(); });
  const linked = base.tables.filter(({ id }) => id !== table.id).flatMap((other) =>
    other.fields.filter((field) => field.type === 'link' && field.options.tableId === table.id).map(({ id, name }) => ({ id, name, table: other.name })));
  return (
    <Dialog title={t('Delete the table "{name}"', { name: table.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button autoFocus onClick={onClose}>{t('Cancel')}</Button><Button look="danger" type="submit" busy={busy} disabled={!isKnown}>{t('Delete table')}</Button></>}>
      <p>{t('"{name}" goes to the trash of this base with all its records, fields and views. From there you can restore it for a while.', { name: table.name })}</p>
      {linked.length > 0 && (
        <section className={styles['users']}>
          <h3>{t('These links to it go with it')}</h3>
          <ul>{linked.map(({ id, name, table: other }) => <li key={id}>{name} <span>{t('in {table}', { table: other })}</span></li>)}</ul>
        </section>
      )}
      <Uses warnings={warnings} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
