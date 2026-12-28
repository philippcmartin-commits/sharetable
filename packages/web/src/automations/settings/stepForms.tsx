import type { ComponentType } from 'react';
import { t } from '@sharetable/shared';
import type { DraftStep, FilterGroup } from '@sharetable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import { valuesFrom } from '../conditions/fromStep.tsx';
import { useEditing, useScope, useStepChange } from '../editing.ts';
import { OneValue } from '../values/OneValue.tsx';
import { BranchesForm } from './BranchesForm.tsx';
import { FieldWrites } from './FieldWrites.tsx';
import { isAdding } from './writes.ts';
import type { Writes } from './writes.ts';
import { TableChoice, ViewChoice, tableOf } from './PlaceChoices.tsx';
import { ScriptForm } from './script/ScriptForm.tsx';
import { SortForm } from './SortForm.tsx';
import { EmailForm } from './telling/EmailForm.tsx';
import { NotifyForm } from './telling/NotifyForm.tsx';
import styles from './Settings.module.css';

type StepOf<T extends DraftStep['type']> = Extract<DraftStep, { type: T }>;
type Form<T extends DraftStep['type']> = ComponentType<{ step: StepOf<T> }>;

function CreateForm({ step }: { step: StepOf<'createRecord'> }) {
  const { base } = useEditing();
  const scope = { ...useScope(step.id), base };
  const change = useStepChange(step);
  const table = tableOf(base, step.tableId);
  const writes = (step.fields ?? {}) as Writes;
  const keys = step.uniqueBy ?? [];
  const usable = table?.fields.filter(({ id, type }) => type !== 'attachment' && writes[id] !== undefined && !isAdding(writes[id])) ?? [];
  return (
    <>
      <TableChoice base={base} value={step.tableId} onChange={(tableId) => { change({ tableId, fields: {}, uniqueBy: [] }, 'table'); }} />
      {table && <FieldWrites table={table} scope={scope} writes={writes} mayAddTo={keys.length > 0} onChange={(fields, topic) => {
        change({ fields: fields as typeof step.fields, uniqueBy: keys.filter((id) => fields[id] !== undefined && !isAdding(fields[id])) }, topic); }} />}
      {table && usable.length > 0 && (
        <section className={styles['section']} aria-label={t('Not twice')}>
          <h3>{t('Not twice')}</h3>
          <Setting plain label={t('There is already such a record if these are the same')}
            hint={keys.length === 0 ? t('Nothing chosen: every run creates a new record.') : t('Then no second one is created, not even when two runs come at the same moment.')}>
            <ChoiceList label={t('Fields that must be the same')} many chosen={keys} choices={usable.map(({ id, name }) => ({ id, name }))}
              onChange={(ids) => { change({ uniqueBy: ids.slice(0, 5) as typeof keys }, 'unique'); }} />
          </Setting>
          {keys.length > 0 && <Setting label={t('What happens with the record that is there')}><Select label={t('What happens with the record that is there')} value={step.whenExists ?? 'addOnly'}
            options={[['addOnly', t('Only add to it, where "Add to what is there" is chosen')], ['update', t('Fill in all fields again')], ['keep', t('Leave it as it is')]]}
              onChange={(whenExists) => { change({ whenExists }, 'exists'); }} /></Setting>}
        </section>
      )}
    </>
  );
}
function UpdateForm({ step }: { step: StepOf<'updateRecord'> }) {
  const { base } = useEditing();
  const scope = { ...useScope(step.id), base };
  const change = useStepChange(step);
  const table = tableOf(base, step.tableId);
  return (
    <>
      <TableChoice base={base} value={step.tableId} onChange={(tableId) => { change({ tableId, recordId: null, fields: {} }, 'table'); }} />
      {table && <Setting plain label={t('Which record')}><OneValue label={t('Which record')} scope={scope} target={{ takes: 'record', tableId: table.id }} value={step.recordId}
        onChange={(recordId) => { change({ recordId }, 'record'); }} /></Setting>}
      {table && <FieldWrites table={table} scope={scope} writes={(step.fields ?? {}) as Writes} mayAddTo onChange={(fields, topic) => { change({ fields: fields as typeof step.fields }, topic); }} />}
    </>
  );
}
function DeleteForm({ step }: { step: StepOf<'deleteRecord'> }) {
  const { base } = useEditing();
  const scope = useScope(step.id);
  const change = useStepChange(step);
  return (
    <>
      <TableChoice base={base} value={step.tableId} onChange={(tableId) => { change({ tableId, recordId: null }, 'table'); }} />
      {step.tableId && <Setting plain label={t('Which record')} hint={t('It goes to the trash and can be restored from there.')}><OneValue label={t('Which record')} scope={scope}
        target={{ takes: 'record', tableId: step.tableId }} value={step.recordId}
        onChange={(recordId) => { change({ recordId }, 'record'); }} /></Setting>}
    </>
  );
}
function FindForm({ step }: { step: StepOf<'findRecords'> }) {
  const { base } = useEditing();
  const scope = useScope(step.id);
  const change = useStepChange(step);
  const table = tableOf(base, step.tableId);
  const by = step.by ?? { kind: 'conditions' as const, filter: { match: 'all' as const, items: [] } };
  return (
    <>
      <TableChoice base={base} value={step.tableId} onChange={(tableId) => { change({ tableId, by: { kind: 'conditions', filter: { match: 'all', items: [] } } }, 'table'); }} />
      {table && <Setting label={t('How they are found')}><Select label={t('How they are found')} value={by.kind} options={[['conditions', t('By conditions')], ['view', t('All that are in a view')]]}
        onChange={(kind) => { change({ by: kind === 'view' ? { kind, viewId: null as never } : { kind, filter: { match: 'all', items: [] } } }, 'by'); }} /></Setting>}
      {table && by.kind === 'view' && <ViewChoice table={table} value={by.viewId} onChange={(viewId) => { change({ by: { kind: 'view', viewId } }, 'view'); }} />}
      {table && by.kind === 'conditions' && (
        <section className={styles['section']} aria-label={t('Conditions')}>
          <h3>{t('Conditions')}</h3>
          <FilterEditor key={table.id} base={base} table={table} filter={by.filter as FilterGroup} mayUseMe={false} keepsAll none={t('No conditions: every record of the table is found.')}
            others={valuesFrom(scope)}
            onChange={(filter) => { change({ by: { kind: 'conditions', filter: (filter ?? { match: 'all', items: [] }) } }, 'filter'); }} />
        </section>
      )}
      {table && <TextField label={t('At most')} type="number" min={1} max={1000} value={String(step.limit ?? '')} hint={t('Up to 1000 records. The rest is left out.')}
        onChange={(text) => { change({ limit: text === '' ? null : Number(text) }, 'limit'); }} />}
    </>
  );
}
function RepeatForm({ step }: { step: StepOf<'repeat'> }) {
  const scope = useScope(step.id);
  const change = useStepChange(step);
  return (
    <Setting plain label={t('Which list')} hint={t('The steps inside run once for each entry, one after the other. There they can use the current entry.')}>
      <OneValue label={t('Which list')} scope={scope} target={{ takes: 'list' }} value={step.items} onChange={(items) => { change({ items }, 'items'); }} />
    </Setting>
  );
}
/** One entry for each kind of step. The compiler asks for a new one. */
export const STEP_FORMS: { readonly [T in DraftStep['type']]: Form<T> } = {
  createRecord: CreateForm, updateRecord: UpdateForm, deleteRecord: DeleteForm, findRecords: FindForm, sortList: SortForm, conditional: BranchesForm, repeat: RepeatForm,
  runScript: ScriptForm, sendEmail: EmailForm, notify: NotifyForm,
};
