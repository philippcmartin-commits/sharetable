import type { ComponentType } from 'react';
import { t } from '@sharetable/shared';
import type { DraftTrigger, FilterGroup, Id, TableDescription } from '@sharetable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { Check, Setting } from '../../structure/settings/Setting.tsx';
import { useEditing } from '../editing.ts';
import { quotedList } from '../../parts/quoted.ts';
import { FieldChoice, TableChoice, ViewChoice, tableOf } from './PlaceChoices.tsx';
import { ScheduleForm } from './schedule/ScheduleForm.tsx';
import { tickingFields } from './ticking.ts';
import styles from './Settings.module.css';

type Kind = NonNullable<DraftTrigger['type']>;
type TriggerOf<T extends Kind> = Extract<DraftTrigger, { type: T }>;
type Form<T extends Kind> = ComponentType<{ trigger: TriggerOf<T>; onChange: (next: Partial<TriggerOf<T>>, topic: string) => void }>;
type WithTable = Exclude<Kind, 'schedule'>;

/** `reset`: what belongs to the table and means nothing for another one. */
function Table({ value, reset = {}, onChange }: { value: Id<'table'> | null | undefined; reset?: object; onChange: (next: never, topic: string) => void }) {
  const { base } = useEditing();
  return <TableChoice base={base} value={value} onChange={(tableId) => { onChange({ tableId, ...reset } as never, 'table'); }} />;
}
const OnlyTable: ComponentType<{ trigger: TriggerOf<WithTable>; onChange: (next: never, topic: string) => void }> = ({ trigger, onChange }) => <Table value={trigger.tableId} onChange={onChange} />;
const useTable = (trigger: { tableId?: Id<'table'> | null | undefined }): TableDescription | null => tableOf(useEditing().base, trigger.tableId);
function Conditions({ title, table, filter, none, onChange }: { title: string; table: TableDescription; filter: FilterGroup | null | undefined; none: string;
  onChange: (filter: FilterGroup | null) => void }) {
  const { base } = useEditing();
  return <section className={styles['section']} aria-label={title}><h3>{title}</h3><FilterEditor key={table.id} base={base} table={table} filter={filter ?? null} mayUseMe={false} keepsAll none={none} onChange={onChange} /></section>;
}

const MatchesForm: Form<'recordMatches'> = ({ trigger, onChange }) => {
  const table = useTable(trigger);
  return (
    <>
      <Table value={trigger.tableId} reset={{ filter: null }} onChange={onChange} />
      {table && <Conditions title={t('Conditions')} table={table} filter={trigger.filter} none={t('Add at least one condition.')} onChange={(filter) => { onChange({ filter }, 'filter'); }} />}
      <p className={styles['note']}>{t('It runs at the moment a record begins to match, once. To run again, the record has to stop matching first.')}</p>
    </>
  );
};
const UpdatedForm: Form<'recordUpdated'> = ({ trigger, onChange }) => {
  const table = useTable(trigger);
  const some = Array.isArray(trigger.fieldIds) ? trigger.fieldIds : null;
  return (
    <>
      <Table value={trigger.tableId} reset={{ viewId: null, fieldIds: 'all' }} onChange={onChange} />
      {table && <Setting label={t('Which changes count')}><Select label={t('Which changes count')} value={some ? 'some' : 'all'} options={[['all', t('Any field|change')], ['some', t('Only certain fields')]]}
        onChange={(which) => { onChange({ fieldIds: which === 'all' ? 'all' : [] }, 'fields'); }} /></Setting>}
      {table && some && <Setting plain label={t('Fields')}><ChoiceList label={t('Fields')} many chosen={some} choices={table.fields.filter(({ type }) => type !== 'button').map(({ id, name }) => ({ id, name }))}
        onChange={(ids) => { onChange({ fieldIds: ids as Id<'field'>[] }, 'fields'); }} /></Setting>}
      {table && <Ticking table={table} chosen={some ?? 'all'} />}
      {table && <Check checked={trigger.viewId != null} disabled={!table.views.some(({ personal, config }) => !personal && config?.type !== 'form')}
        onChange={(isOn) => { onChange({ viewId: isOn ? table.views.find(({ personal, config }) => !personal && config?.type !== 'form')?.id ?? null : null }, 'view');
          }}>{t('Only records that are in a certain view')}</Check>}
      {table && trigger.viewId != null && <ViewChoice table={table} value={trigger.viewId} onChange={(viewId) => { onChange({ viewId }, 'view'); }} />}
    </>
  );
};
/** Nobody expects that time alone starts it, and it may start for every record. */
function Ticking({ table, chosen }: { table: TableDescription; chosen: readonly Id<'field'>[] | 'all' }) {
  const names = tickingFields(useEditing().base, table.id).filter(({ id }) => chosen === 'all' || chosen.includes(id)).map(({ name }) => name);
  if (names.length === 0) return null;
  const isOne = names.length === 1;
  const values = { names: quotedList(names) };
  return <p className={styles['notice']}>{isOne ? t('{names} changes with the time, so this can start every five minutes for each record.', values)
    : t('{names} change with the time, so this can start every five minutes for each record.', values)} {
    chosen === 'all' ? isOne ? t('Choose "Only certain fields" and leave it out if you don\'t want that.') : t('Choose "Only certain fields" and leave them out if you don\'t want that.')
      : isOne ? t('Leave it out if you don\'t want that.|field') : t('Leave them out if you don\'t want that.|fields')}</p>;
}
const EntersForm: Form<'recordEntersView'> = ({ trigger, onChange }) => {
  const table = useTable(trigger);
  return <><Table value={trigger.tableId} reset={{ viewId: null }} onChange={onChange} />{table && <ViewChoice table={table} value={trigger.viewId}
    onChange={(viewId) => { onChange({ viewId }, 'view'); }} />}</>;
};
const CellForm: Form<'cellChanged'> = ({ trigger, onChange }) => {
  const table = useTable(trigger);
  const field = table?.fields.find(({ id }) => id === trigger.fieldId);
  // The conditions are only about this one field, so it is the only one there is.
  const alone = table && field ? { ...table, fields: [field], primaryFieldId: field.id } : null;
  const side = (which: 'from' | 'to', label: string, title: string) => alone && (
    <>
      <Check checked={trigger[which] != null} onChange={(isOn) => { onChange({ [which]: isOn ? { match: 'all', items: [] } : null }, which); }}>{label}</Check>
      {trigger[which] != null && <Conditions key={alone.primaryFieldId} title={title} table={alone} filter={trigger[which]} none={t('Add at least one condition.')}
        onChange={(filter) => { onChange({ [which]: filter ?? { match: 'all', items: [] } }, which); }} />}
    </>
  );
  return (
    <>
      <Table value={trigger.tableId} reset={{ fieldId: null, from: null, to: null }} onChange={onChange} />
      {table && <FieldChoice table={table} value={trigger.fieldId} onChange={({ id }) => { onChange({ fieldId: id, from: null, to: null }, 'field'); }} />}
      {side('from', t('Only from certain values'), t('Before the change'))}
      {side('to', t('Only to certain values'), t('After the change'))}
      {alone && trigger.from == null && trigger.to == null && <p className={styles['note']}>{t('Every change of this field counts.')}</p>}
    </>
  );
};
const FormForm: Form<'formSubmitted'> = ({ trigger, onChange }) => {
  const table = useTable(trigger);
  return <><Table value={trigger.tableId} reset={{ formId: null }} onChange={onChange} />{table && <ViewChoice table={table} kind="form" value={trigger.formId as Id<'view'> | null | undefined}
    onChange={(formId) => { onChange({ formId }, 'form'); }} />}</>;
};
const ButtonForm: Form<'buttonClicked'> = ({ trigger, onChange }) => {
  const table = useTable(trigger);
  const { state: { view } } = useEditing();
  const buttons = table?.fields.filter((field) => field.type === 'button' && field.options.automationId === view.id) ?? [];
  return (
    <>
      <Table value={trigger.tableId} onChange={onChange} />
      {table && <div className={styles['next']}><h3>{t('Buttons that start it')}</h3>
        {buttons.length > 0 ? <ul>{buttons.map(({ id, name }) => <li key={id}>{name}</li>)}</ul>
          : <p>{t('None yet. Add a button field to {table}, or open the settings of one, and choose this automation there.', { table: table.name })}</p>}</div>}
    </>
  );
};
const SCOPES = [['all', t('Comments and replies')], ['topLevel', t('Only comments, no replies')], ['replies', t('Only replies')]] as const;
const CommentForm: Form<'commentCreated'> = ({ trigger, onChange }) => (
  <><Table value={trigger.tableId} onChange={onChange} /><Setting label={t('Which comments')}><Select label={t('Which comments')} value={trigger.scope ?? 'all'} options={SCOPES}
    onChange={(scope) => { onChange({ scope }, 'scope'); }} /></Setting></>
);
const ReactionForm: Form<'reactionAdded'> = ({ trigger, onChange }) => (
  <>
    <Table value={trigger.tableId} onChange={onChange} />
    <Setting label={t('On which comments')}><Select label={t('On which comments')} value={trigger.scope ?? 'all'} options={SCOPES} onChange={(scope) => { onChange({ scope }, 'scope'); }} /></Setting>
    <TextField label={t('Only with this emoji')} value={trigger.emoji ?? ''} maxLength={40} autoComplete="off" hint={t('Empty: any reaction counts.')}
      onChange={(emoji) => { onChange({ emoji: emoji.trim() || null }, 'emoji'); }} />
  </>
);
/** One entry for each way to start. The compiler asks for a new one. */
export const TRIGGER_FORMS: { readonly [T in Kind]: Form<T> } = {
  recordMatches: MatchesForm, recordCreated: OnlyTable as Form<'recordCreated'>, recordUpdated: UpdatedForm, cellChanged: CellForm, recordEntersView: EntersForm, formSubmitted: FormForm,
  buttonClicked: ButtonForm, schedule: ({ trigger, onChange }) => <ScheduleForm trigger={trigger} onChange={onChange} />, commentCreated: CommentForm, reactionAdded: ReactionForm,
};
