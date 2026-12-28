import { useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { loadBase } from '../../state/places.ts';
import { freeName } from '../../structure/freeName.ts';
import { may } from '../../structure/rights.ts';
import { Check } from '../../structure/settings/Setting.tsx';
import { chosenTable, isChosen, TableChoice } from './TableChoice.tsx';
import type { TableDraft } from './TableChoice.tsx';
import styles from '../making/Making.module.css';

interface Props {
  base: BaseDescription; table: TableDescription; /** Its names are linked. null: an ordinary link, which follows nothing. */ names: FieldDescription | null;
  onSaved?: ((id: Id<'field'>) => void) | undefined; onClose: () => void;
}
/** Why the sync can't make records in this table, or null. */
function whyNoneMade(table: TableDescription | null): string | null {
  if (!table) return null;
  if (table.sync) return t('This table is a copy itself, so its records are made in the other base.');
  const first = table.fields.find(({ id }) => id === table.primaryFieldId);
  return first?.type === 'text' || first?.type === 'longText' ? null : t('The first field of this table is not a text, so no names can be written into it.');
}
const nameFor = (table: TableDescription, wanted: string): string => freeName(wanted, table.fields.map(({ name }) => name));

/** A link that belongs to this base, beside the fields that come from another one. */
export function LinkHere({ base, table, names, onSaved, onClose }: Props) {
  const tables = base.tables.filter((one) => one.permissions.includes('record.read') && !(names && one.id === table.id));
  const [draft, setDraft] = useState<TableDraft>({ isNew: tables.length === 0, tableId: null, name: names?.name ?? '' });
  /** null: as the table is called. */ const [name, setName] = useState<string | null>(null);
  const [makes, setMakes] = useState(true);
  const [reverse, setReverse] = useState(true);
  /** If the link fails after its table was made, a second try doesn't make another table. */ const madeTable = useRef<{ name: string; id: Id<'table'> } | null>(null);
  const isTable = useRef(false);
  const target = chosenTable(base, draft);
  const called = name ?? nameFor(table, (draft.isNew ? draft.name.trim() : target?.name) || t('Link|field'));
  const whyNone = names && whyNoneMade(target);
  const mayAdd = draft.isNew || (target !== null && may(target, 'schema.manage'));
  const withReverse = reverse && mayAdd;
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    const tableName = draft.name.trim();
    const save = async (): Promise<{ id: Id<'field'>; warnings: string[] }> => {
      if (names) {
        const body = { namesFieldId: names.id, table: draft.isNew ? { name: tableName } : { id: draft.tableId! }, makes: makes && whyNone === null, name: called.trim(), withReverse };
        const { fieldId, warnings } = await call('linkSyncNames', { params: { baseId: base.id, syncId: table.sync!.id }, body });
        return { id: fieldId, warnings };
      }
      if (draft.isNew && madeTable.current?.name !== tableName) {
        isTable.current = true;
        const { id } = await call('createTable', { params: { baseId: base.id }, body: { name: tableName, fields: [{ name: t('Name'), type: 'text', options: {} }] } });
        madeTable.current = { name: tableName, id };
      }
      isTable.current = false;
      const tableId = draft.isNew ? madeTable.current!.id : draft.tableId!;
      return call('createField', { params: { baseId: base.id, tableId: table.id }, body: { name: called.trim(), type: 'link', options: { tableId, single: false, withReverse } } });
    };
    const { id, warnings } = await save();
    await loadBase();
    onSaved?.(id);
    onClose();
    if (names) say(t('"{field}" is made. The names are being linked.', { field: called.trim() }));
    for (const warning of warnings) say(warning);
  });
  // Without names these are two requests, and both call it "name".
  const [nameError, tableError] = isTable.current ? [null, errorAt('name')] : [errorAt('name'), errorAt('table')];
  return (
    <Dialog title={names ? t('Link the names in "{field}" to a table here', { field: names.name }) : t('Add a link to another table')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!isChosen(base, draft) || !called.trim()}>{names ? t('Link the names') : t('Add the link')}</Button></>}>
      <div className={styles['part']}>
        <p>{names ? t('Beside "{field}" a second field is made: a link that belongs to this base. Each name is looked for in the table that you choose. When the names change in the other base, the link follows.', { field: names.name })
          : t('The link belongs to this base only. Whether this table comes from another base makes no difference to it.')}</p>
        <p><strong>{t('Nothing of it goes back to the other base.')}</strong></p>
        <TableChoice tables={tables} own={table.id} draft={draft} onChange={setDraft} error={tableError} />
        {names && (target || draft.isNew) && (
          <Check checked={makes && whyNone === null} disabled={whyNone !== null} onChange={setMakes} hint={whyNone ?? t('Otherwise only names are linked that have a record already.')}>
            {t('Make a record for each name that has none yet')}
          </Check>
        )}
        <TextField label={t('Name of the new field')} value={called} required maxLength={255} autoComplete="off" error={nameError} onChange={setName} />
        {(target || draft.isNew) && <Check checked={withReverse} disabled={!mayAdd} onChange={setReverse} hint={mayAdd ? undefined : t('You can\'t change the fields of that table.')}>{t('Show the links on the other side too')}</Check>}
        {names && <Rules />}
        <FormError>{error}</FormError>
      </div>
    </Dialog>
  );
}
/** What nobody would expect without being told. */
const Rules = () => (
  <section className={styles['part']} aria-label={t('Good to know')}>
    <h3>{t('Good to know')}</h3>
    <ul className={styles['lines']}>
      <li>{t('Everybody who can open the table you choose sees the names there.')}</li>
      <li>{t('Links that somebody adds here stay. A link that somebody takes away here does not come back.')}</li>
      <li>{t('If a name belongs to several records here, it is not linked, because nobody can say which one is meant.')}</li>
      <li>{t('A record that the sync made gets the new name if it changes in the other base. Your own records keep theirs. Nothing here is deleted.')}</li>
      <li>{t('If the names become a real link later, this link stays, but it follows no longer.')}</li>
    </ul>
  </section>
);
