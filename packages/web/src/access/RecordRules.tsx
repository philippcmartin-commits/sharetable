import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { AccessAnswer, BaseDescription, FilterGroup, Id, PeopleAnswer, RoleSummary } from '@sharetable/shared';
import { Sure } from '../parts/Sure.tsx';
import { FormError } from '../parts/FormError.tsx';
import { call } from '../api/call.ts';
import { FilterEditor } from '../filter/FilterEditor.tsx';
import { FilterFormContext, useFilterForm } from '../filter/filterForm.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Empty } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { sayWith } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { askBeforeOpening } from '../state/openQuestion.ts';
import { recordRuleRows, recordsText } from './accessRows.ts';
import type { RecordRuleRow } from './accessRows.ts';
import { recordRuleBody } from './bodies.ts';
import { principalName, principalOption } from './principals.ts';
import type { RecordChoice } from './bodies.ts';
import { PrincipalSelect } from './PrincipalSelect.tsx';
import { ReplaceRule } from './ReplaceRule.tsx';
import { currentRules, recordRuleLike } from './sameRule.ts';
import styles from './RecordRules.module.css';

type Asking = { kind: 'new' } | { kind: 'change'; row: RecordRuleRow } | { kind: 'remove'; row: RecordRuleRow };
const CHOICES: readonly (readonly [RecordChoice, string])[] = [
  ['all', t('All records')], ['none', t('No records')], ['filter', t('Only records that match a filter')],
];

/** Which records of a table a role, group or user may see. */
export function RecordRules({ base, roles, people, rules, onChanged }: {
  base: BaseDescription; roles: RoleSummary[]; people: PeopleAnswer;
  rules: AccessAnswer['recordRules']; onChanged: () => void;
}) {
  const rows = recordRuleRows(rules, roles, people, base);
  const [asking, setAsking] = useState<Asking | null>(null);
  return (
    <section className={styles['section']} aria-label={t('Record rules')}>
      <header className={styles['header']}>
        <h2>{t('Record rules')}</h2>
        <Button icon="plus" disabled={base.tables.length === 0} onClick={() => { setAsking({ kind: 'new' }); }}>{t('New record rule')}</Button>
      </header>
      <p className={styles['note']}>
        {t('Without a record rule, everyone who may read the table sees all of its records. When several rules apply to someone, a record needs to match one of them. What they may change still follows from their role and field rules.')}
      </p>
      {rows.length === 0 && (
        <Empty title={t('No record rules')}><p>{base.tables.length === 0 ? t('This base has no tables yet.') : t('Limit which records a role, group or user sees.')}</p></Empty>
      )}
      {rows.length > 0 && (
        <div className={styles['tableWrap']}>
          <table className={styles['table']}>
            <thead>
              <tr>
                <th scope="col">{t('Table')}</th><th scope="col">{t('Who')}</th><th scope="col">{t('Records')}</th>
                <th scope="col"><span className="unseen">{t('Actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key}>
                  <td>{row.tableName}</td>
                  <td>{row.who}</td>
                  <td>{row.recordsLabel}</td>
                  <td>
                    <Button look="quiet" icon="pencil" aria-label={t('Change the rule for {who} on {name}', { who: row.who, name: row.tableName })}
                      onClick={() => { setAsking({ kind: 'change', row }); }}>{t('Change')}</Button>
                    <Button look="quiet" icon="cross" aria-label={t('Remove the rule for {who} on {name}', { who: row.who, name: row.tableName })}
                      onClick={() => { setAsking({ kind: 'remove', row }); }}>{t('Remove')}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {asking?.kind === 'new' && <RecordRuleDialog base={base} roles={roles} people={people} onClose={() => { setAsking(null); }} onChanged={onChanged} />}
      {asking?.kind === 'change' && <RecordRuleDialog base={base} roles={roles} people={people} old={asking.row.rule} onClose={() => { setAsking(null); }} onChanged={onChanged} />}
      {asking?.kind === 'remove' && (
        <Sure title={t('Remove the rule for {who} on {name}?', { who: asking.row.who, name: asking.row.tableName })}
          text={t('Without it, everyone who may read the table sees its records, as far as other rules allow.')}
          onYes={() => askBeforeOpening((open) => call('removeRule', { params: { baseId: base.id, ruleId: asking.row.key }, query: { open: open.join(',') } })).then(({ warnings }) => {
            onChanged();
            sayWith(t('The rule for {who} on {name} is removed.', { who: asking.row.who, name: asking.row.tableName }), warnings);
          })} onClose={() => { setAsking(null); }} />
      )}
    </section>
  );
}

/** `old`: the rule that is changed. For whom and for which table stays, because another one of these is another rule. */
function RecordRuleDialog({ base, roles, people, old, onClose, onChanged }: {
  base: BaseDescription; roles: RoleSummary[]; people: PeopleAnswer; old?: RecordRuleRow['rule']; onClose: () => void; onChanged: () => void;
}) {
  const [tableId, setTableId] = useState<string>(old?.tableId ?? base.tables[0]?.id ?? '');
  const [principal, setPrincipal] = useState(old ? principalOption(old.principal) : 'everyone');
  const [records, setRecords] = useState<RecordChoice>(old?.records === 'all' ? 'all' : typeof old?.records === 'object' && old.records ? 'filter' : 'none');
  const [filter, setFilter] = useState<FilterGroup | null>(typeof old?.records === 'object' ? old.records : null);
  const table = base.tables.find((one) => one.id === tableId);
  const body = recordRuleBody({ principal, tableId, records, filter });
  const tableOptions: readonly (readonly [string, string])[] = base.tables.map((one) => [one.id, one.name]);
  const { form, isComplete } = useFilterForm();
  const [isEmpty, setIsEmpty] = useState(false);
  /** The rule that is there already, once somebody tried to save another one. */
  const [there, setThere] = useState<RecordRuleRow['rule'] | null>(null);
  const { busy, submit, error } = useSubmit(async () => {
    // The rule that is saved is the one that is shown, so nothing half-written is left out in silence.
    if (!isComplete()) return;
    setIsEmpty(records === 'filter' && !filter);
    if (!body) return;
    if (!there) {
      const now = recordRuleLike((await currentRules(base.id)).recordRules, body);
      const known = old ? old.records : body.records;
      if (now && JSON.stringify(now.records) !== JSON.stringify(known)) { setThere(now); return; }
    }
    const { warnings } = await askBeforeOpening((open) => call('setRecordRule', { params: { baseId: base.id }, body: { ...body, open: open as Id<'table'>[] } }));
    onChanged();
    sayWith(t('Record rule saved.'), warnings);
    onClose();
  });
  if (there && body) {
    const names = { who: principalName(body.principal, people, roles), name: table?.name ?? t('this table'), records: recordsText(there.records) };
    return <ReplaceRule text={old ? t('Somebody else changed the rule for {who} on {name} in the meantime: {records}. Replace it with yours?', names)
      : t('There is already a rule for {who} on {name}: {records}. Replace it with yours?', names)}
      busy={busy} error={error} onBack={() => { setThere(null); }} onReplace={submit} onClose={onClose} />;
  }
  return (
    <Dialog key="form" title={old ? t('Change the record rule') : t('New record rule')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!tableId}>{t('Save rule')}</Button></>}>
      {old && <p className={styles['note']}>{t('For {who} on {name}.', { who: principalName(old.principal, people, roles), name: table?.name ?? t('this table') })}</p>}
      {!old && <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Table')}</span>
        <Select label={t('Table')} value={tableId} options={tableOptions} onChange={(value) => { setTableId(value); setFilter(null); }} />
      </div>}
      {!old && <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Who')}</span>
        <PrincipalSelect label={t('Who')} value={principal} people={people} roles={roles} onChange={setPrincipal} />
      </div>}
      <div className={styles['field']}>
        <span className={styles['label']} aria-hidden="true">{t('Records')}</span>
        <Select<RecordChoice> label={t('Records')} value={records} options={CHOICES} onChange={(next) => { setRecords(next); setIsEmpty(false); }} />
      </div>
      {records === 'filter' && table && (
        <FilterFormContext value={form}><FilterEditor key={table.id} base={base} table={table} filter={filter} mayUseMe onChange={(next) => { setFilter(next); setIsEmpty(false); }} /></FilterFormContext>
      )}
      <FormError>{isEmpty ? t('The filter has no condition yet. Add one, or choose "All records".') : error}</FormError>
    </Dialog>
  );
}
