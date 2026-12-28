import { useRef, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { BaseDescription, Explanation, Id, PeopleAnswer } from '@sharetable/shared';
import { FormError } from '../parts/FormError.tsx';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { fieldIn } from '../fields/look.ts';
import { RecordPicker } from '../filter/Pickers.tsx';
import { Button } from '../parts/Button.tsx';
import { Select } from '../parts/Select.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { startViewAs } from '../state/viewAs.ts';
import { FIELD_ACCESS_TEXTS } from './accessRows.ts';
import { checkTarget } from './bodies.ts';
import { Permissions, Reasons } from './Permissions.tsx';
import styles from './Check.module.css';

interface Asked { isBusy: boolean; result: Explanation | null; error: string | null }
const NOTHING: Asked = { isBusy: false, result: null, error: null };
/** Why a person may or may not do something, and a read-only view as them. */
export function Check({ base, people }: { base: BaseDescription; people: PeopleAnswer }) {
  const [userId, setUserId] = useState('');
  const [tableId, setTableId] = useState('');
  const [fieldId, setFieldId] = useState('');
  const [recordId, setRecordId] = useState('');
  const [{ isBusy, result, error }, setAsked] = useState<Asked>(NOTHING);
  const table = base.tables.find((one) => one.id === tableId);
  const person = people.users.find((one) => one.id === userId);
  const personOptions: readonly (readonly [string, string])[] = [
    ['', t('Choose a person')], ...people.users.toSorted((a, b) => a.name.localeCompare(b.name, locale())).map((one) => [one.id, one.name] as const),
  ];
  const tableOptions: readonly (readonly [string, string])[] = [
    ['', t('The whole base')], ...base.tables.map((one) => [one.id, t('Table: {name}', { name: one.name })] as const),
  ];
  const fieldOptions: readonly (readonly [string, string])[] = [
    ['', t('No field')], ...(table?.fields.map((one) => [one.id, one.name] as const) ?? []),
  ];
  /** Goes up with every question and every other choice. An answer to an earlier one belongs to somebody or something else. */
  const turn = useRef(0);
  const forget = (): void => { turn.current += 1; setAsked(NOTHING); };
  const changePerson = (value: string): void => { setUserId(value); forget(); };
  const changeTable = (value: string): void => { setTableId(value); setFieldId(''); setRecordId(''); forget(); };
  const changeField = (value: string): void => { setFieldId(value); if (value !== '') setRecordId(''); forget(); };
  const changeRecord = (ids: readonly string[]): void => {
    const next = ids.at(-1) ?? '';
    setRecordId(next);
    if (next !== '') setFieldId('');
    forget();
  };
  const explain = (): void => {
    if (userId === '') return;
    forget();
    const mine = turn.current;
    const show = (asked: Asked): void => { if (mine === turn.current) setAsked(asked); };
    setAsked({ ...NOTHING, isBusy: true });
    call('explainAccess', { params: { baseId: base.id }, body: { userId: userId as Id<'user'>, target: checkTarget(base.id, tableId, fieldId, recordId) } })
      .then((answer) => { show({ ...NOTHING, result: answer }); }, (failed: unknown) => { show({ ...NOTHING, error: messageOf(failed) }); });
  };
  const viewAs = useSubmit(async () => {
    if (userId === '') return;
    await startViewAs(base.id, userId as Id<'user'>);
  });
  const field = result?.field ? fieldIn(base, fieldId as Id<'field'>) : null;
  return (
    <section className={styles['section']} aria-label={t('Check access')}>
      <header className={styles['header']}><h2>{t('Check')}</h2></header>
      <p className={styles['note']}>{t('Choose a person and, if you want, a table, a field or a record. You see what they may do and which rules decide.')}</p>
      <div className={styles['form']}>
        <div className={styles['field']}>
          <span className={styles['label']} aria-hidden="true">{t('Person')}</span>
          <Select<string> label={t('Person')} value={userId} options={personOptions} onChange={changePerson} />
        </div>
        <div className={styles['field']}>
          <span className={styles['label']} aria-hidden="true">{t('Table')}</span>
          <Select<string> label={t('Table')} value={tableId} options={tableOptions} onChange={changeTable} />
        </div>
        {table && (
          <div className={styles['field']}>
            <span className={styles['label']} aria-hidden="true">{t('Field')}</span>
            <Select<string> label={t('Field')} value={fieldId} options={fieldOptions} onChange={changeField} />
          </div>
        )}
        {table && (
          <div className={styles['field']}>
            <span className={styles['label']} aria-hidden="true">{t('Record')}</span>
            <div className={styles['row']}>
              <RecordPicker base={base} tableId={table.id} many={false} chosen={recordId === '' ? [] : [recordId]} onChange={changeRecord} />
              {recordId !== '' && (
                <Button look="quiet" icon="cross" onClick={() => { setRecordId(''); forget(); }}>{t('Clear record')}</Button>
              )}
            </div>
          </div>
        )}
        <div className={styles['actions']}>
          <Button look="main" busy={isBusy} disabled={userId === ''} onClick={explain}>{t('Check access')}</Button>
        </div>
        <FormError>{error}</FormError>
      </div>
      <div className={styles['viewAs']}>
        <Button icon="eye" busy={viewAs.busy} disabled={userId === ''} onClick={() => { viewAs.submit(); }}>{t('See the base as this person')}</Button>
        <p className={styles['note']}>{t('While this is on, everything in the base is read only. Stop it from the sidebar.')}</p>
        <FormError>{viewAs.error}</FormError>
      </div>
      {result && (
        <section className={styles['result']} aria-label={t('Result')}>
          <h3>{person ? t('What {name} may do', { name: person.name }) : t('What this person may do')}</h3>
          {result.field && (
            <div className={styles['part']}>
              <h4>{t('Field: {name}', { name: field?.name ?? t('Unknown field') })}</h4>
              <p>{FIELD_ACCESS_TEXTS[result.field.access]}</p>
              <Reasons reasons={result.field.reasons} />
            </div>
          )}
          {result.record && (
            <div className={styles['part']}>
              <h4>{t('Record')}</h4>
              <p>{result.record.allowed ? t('Visible') : t('Not visible')}</p>
              <Reasons reasons={result.record.reasons} />
            </div>
          )}
          <Permissions permissions={result.permissions} />
        </section>
      )}
    </section>
  );
}
