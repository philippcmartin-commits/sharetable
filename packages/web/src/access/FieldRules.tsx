import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { AccessAnswer, BaseDescription, FieldAccess, PeopleAnswer, RoleSummary } from '@sharetable/shared';
import { Sure } from '../parts/Sure.tsx';
import { FormError } from '../parts/FormError.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Empty } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { sayWith, tell } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { FIELD_ACCESSES, FIELD_ACCESS_TEXTS, fieldRuleRows } from './accessRows.ts';
import type { FieldRuleRow } from './accessRows.ts';
import { fieldRuleBody } from './bodies.ts';
import { principalName, principalOption } from './principals.ts';
import { PrincipalSelect } from './PrincipalSelect.tsx';
import { ReplaceRule } from './ReplaceRule.tsx';
import { currentRules, fieldRuleLike } from './sameRule.ts';
import styles from './FieldRules.module.css';

const NOW: Record<FieldAccess, (names: { field: string; who: string }) => string> = {
  hidden: (names) => t('Access to {field} for {who} is now hidden.', names),
  readOnly: (names) => t('Access to {field} for {who} is now read only.', names),
  editable: (names) => t('Access to {field} for {who} is now editable.', names),
};
type Asking = { kind: 'new' } | { kind: 'remove'; row: FieldRuleRow };

/** Hidden, read only or editable for a role, group or user, per field of a table. */
export function FieldRules({ base, roles, people, rules, onChanged }: {
  base: BaseDescription; roles: RoleSummary[]; people: PeopleAnswer;
  rules: AccessAnswer['fieldRules']; onChanged: () => void;
}) {
  const rows = fieldRuleRows(rules, roles, people, base);
  const [asking, setAsking] = useState<Asking | null>(null);
  const changeAccess = (row: FieldRuleRow, access: FieldAccess): void => {
    const body = fieldRuleBody({ principal: principalOption(row.rule.principal), fieldId: row.fieldId, access });
    if (!body) return;
    tell(call('setFieldRule', { params: { baseId: base.id }, body }).then(({ warnings }) => {
      onChanged();
      sayWith(NOW[access]({ field: row.fieldName, who: row.who }), warnings);
    }));
  };
  const accessOptions: readonly (readonly [FieldAccess, string])[] = FIELD_ACCESSES.map((one) => [one, FIELD_ACCESS_TEXTS[one]]);
  return (
    <section className={styles['section']} aria-label={t('Field rules')}>
      <header className={styles['header']}>
        <h2>{t('Field rules')}</h2>
        <Button icon="plus" disabled={base.tables.length === 0} onClick={() => { setAsking({ kind: 'new' }); }}>{t('New field rule')}</Button>
      </header>
      <p className={styles['note']}>{t('A rule hides a field or makes it read only for a role, group or user. When several apply, the most open one wins.')}</p>
      {rows.length === 0 && (
        <Empty title={t('No field rules')}><p>{base.tables.length === 0 ? t('This base has no tables yet.') : t('Hide a field or make it read only for a role, group or user.')}</p></Empty>
      )}
      {rows.length > 0 && (
        <div className={styles['tableWrap']}>
          <table className={styles['table']}>
            <thead>
              <tr>
                <th scope="col">{t('Table')}</th><th scope="col">{t('Field')}</th><th scope="col">{t('Who')}</th><th scope="col">{t('Access')}</th>
                <th scope="col"><span className="unseen">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.tableName}</td>
                  <td>{row.fieldName}</td>
                  <td>{row.who}</td>
                  <td>
                    <Select<FieldAccess> label={t('Access to {field} for {who}', { field: row.fieldName, who: row.who })} value={row.rule.access}
                      options={accessOptions} onChange={(access) => { changeAccess(row, access); }} />
                  </td>
                  <td>
                    <Button look="quiet" icon="cross" aria-label={t('Remove the rule for {who} on {name}', { who: row.who, name: row.fieldName })}
                      onClick={() => { setAsking({ kind: 'remove', row }); }}>{t('Remove')}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking?.kind === 'new' && <FieldRuleDialog base={base} roles={roles} people={people} onClose={() => { setAsking(null); }} onChanged={onChanged} />}
      {asking?.kind === 'remove' && (
        <Sure title={t('Remove the rule for {who} on {name}?', { who: asking.row.who, name: asking.row.fieldName })}
          text={t('Only the other rules and the role of {who} then decide what they may do with {field} in {table}.', { who: asking.row.who, field: asking.row.fieldName, table: asking.row.tableName })}
          onYes={() => call('removeRule', { params: { baseId: base.id, ruleId: asking.row.key } }).then(({ warnings }) => {
            onChanged();
            sayWith(t('The rule for {who} on {name} is removed.', { who: asking.row.who, name: asking.row.fieldName }), warnings);
          })} onClose={() => { setAsking(null); }} />
      )}
    </section>
  );
}

function FieldRuleDialog({ base, roles, people, onClose, onChanged }: {
  base: BaseDescription; roles: RoleSummary[]; people: PeopleAnswer; onClose: () => void; onChanged: () => void;
}) {
  const [tableId, setTableId] = useState(base.tables[0]?.id ?? '');
  const [fieldId, setFieldId] = useState('');
  const [principal, setPrincipal] = useState('everyone');
  const [access, setAccess] = useState<FieldAccess>('hidden');
  const table = base.tables.find((one) => one.id === tableId);
  const body = fieldRuleBody({ principal, fieldId, access });
  const tableOptions: readonly (readonly [string, string])[] = base.tables.map((one) => [one.id, one.name]);
  const fieldOptions: readonly (readonly [string, string])[] = [['', t('Choose a field')], ...(table?.fields.map((one) => [one.id, one.name] as const) ?? [])];
  /** What the rule says that is there already, once somebody tried to save another one. */
  const [there, setThere] = useState<FieldAccess | null>(null);
  const { busy, submit, error } = useSubmit(async () => {
    if (!body) return;
    if (there === null) {
      const same = fieldRuleLike((await currentRules(base.id)).fieldRules, body);
      if (same && same.access !== access) { setThere(same.access); return; }
    }
    const { warnings } = await call('setFieldRule', { params: { baseId: base.id }, body });
    onChanged();
    sayWith(t('Field rule saved.'), warnings);
    onClose();
  });
  if (there !== null && body) {
    const name = table?.fields.find(({ id }) => id === fieldId)?.name ?? t('this field');
    return <ReplaceRule text={t('There is already a rule for {who} on {name}: {there}. Replace it with {next}?', {
      who: principalName(body.principal, people, roles), name, there: FIELD_ACCESS_TEXTS[there], next: FIELD_ACCESS_TEXTS[access],
    })}
      busy={busy} error={error} onBack={() => { setThere(null); }} onReplace={submit} onClose={onClose} />;
  }
  return (
    <Dialog key="form" title={t('New field rule')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!body}>{t('Save rule')}</Button></>}>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Table')}</span>
        <Select label={t('Table')} value={tableId} options={tableOptions} onChange={(value) => { setTableId(value); setFieldId(''); }} />
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Field')}</span>
        <Select<string> label={t('Field')} value={fieldId} options={fieldOptions} onChange={setFieldId} />
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Who')}</span>
        <PrincipalSelect label={t('Who')} value={principal} people={people} roles={roles} onChange={setPrincipal} />
      </div>
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Access')}</span>
        <Select<FieldAccess> label={t('Access')} value={access} options={FIELD_ACCESSES.map((one) => [one, FIELD_ACCESS_TEXTS[one]])}
          onChange={setAccess} />
      </div>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
