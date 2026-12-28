import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, TableDescription } from '@sharetable/shared';
import { isWritable } from '../../fields/fieldTypes.ts';
import { Conditions } from '../../interfaces/build/settings/Conditions.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Select } from '../../parts/Select.tsx';
import { Check, Setting } from '../../structure/settings/Setting.tsx';
import { OrderPanel } from '../../view/settings/OrderPanel.tsx';
import { fittingFields, sourceFor } from './chosen.ts';
import type { FieldNeed, Source, TableNeed } from './chosen.ts';
import styles from './Choosing.module.css';

/** `topic`: what is typed one letter after the other is taken back together. null: this table isn't chosen any more. */
type ChangeSource = (make: (now: Source) => Source, label: string, topic?: string) => void;
interface SourceProps { base: BaseDescription; need: TableNeed; chosen: Source | undefined; /** Another table. */ onTable: (next: Source) => void; onChange: ChangeSource; children?: ReactNode }

/** One table that an extension needs: which one it is, what stands for its fields, which records, and what may be changed. */
export function SourceBox({ base, need, chosen, onTable, onChange, children }: SourceProps) {
  const table = base.tables.find(({ id }) => id === chosen?.source.tableId);
  const label = t('Table for {what}', { what: need.label });
  return (
    <section className={styles['box']} aria-label={need.label}>
      <h4>{need.label}</h4>
      {need.help && <p className={styles['soft']}>{need.help}</p>}
      <Setting label={t('Table')} hint={chosen && !table ? t('The table was deleted, or you can\'t open it. Choose another one.') : undefined}>
        <Select<string> label={label} value={table?.id ?? ''} options={[...(table ? [] : [['', t('Choose a table')] as const]), ...base.tables.map(({ id, name }) => [id, name] as const)]}
          onChange={(id) => { const next = base.tables.find((one) => one.id === id); if (next) onTable(sourceFor(need, next)); }} />
      </Setting>
      {table && chosen && (
        <>
          {need.fields.map((field) => <FieldChoice key={field.key} need={field} table={table} chosen={chosen} onChange={onChange} />)}
          <Setting label={t('Only records where')} plain>
            <Conditions base={base} table={table} filter={chosen.source.filter} none={t('All records of the table are there.')} onChange={(filter) => {
              onChange((now) => ({ ...now, source: { ...now.source, filter } }), t('the change of the conditions'), `filter ${need.key}` /* no text */); }} />
          </Setting>
          <Setting label={t('Order')} hint={t('Unless the extension wants another one.')} plain>
            <OrderPanel what="sort" table={table} order={chosen.source.sort} most={10} onChange={(sort) => { onChange((now) => ({ ...now, source: { ...now.source, sort } }), t('the change of the order')); }} />
          </Setting>
          <Rights base={base} need={need} table={table} chosen={chosen} onChange={onChange} />
          {children}
        </>
      )}
    </section>
  );
}

function FieldChoice({ need, table, chosen, onChange }: { need: FieldNeed; table: TableDescription; chosen: Source; onChange: ChangeSource }) {
  const ids = chosen.fields[need.key] ?? [];
  const fitting = fittingFields(need, table);
  const set = (next: readonly string[]): void => { onChange((now) => ({ ...now, fields: { ...now.fields, [need.key]: next as typeof ids } }), t('another field')); };
  const gone = ids.filter((id) => !fitting.some((field) => field.id === id));
  const hint = [need.help, fitting.length === 0 ? t('This table has no field that fits.') : '', gone.length > 0 ? t('What was chosen was deleted, or doesn\'t fit.') : ''].filter(Boolean).join(' ') || undefined;
  if (need.many) {
    return (
      <Setting label={need.label} hint={hint} plain>
        <ChoiceList label={need.label} many chosen={ids} choices={fitting.map(({ id, name }) => ({ id, name }))} onChange={set} />
      </Setting>
    );
  }
  const [id = ''] = ids;
  return (
    <Setting label={need.label} hint={hint}>
      <Select<string> label={need.label} value={id} onChange={(next) => { set(next === '' ? [] : [next]); }} options={[
        ...(id === '' || need.optional ? [['', need.optional ? t('Without it') : t('Choose a field')] as const] : []),
        ...(gone.length > 0 ? [[id, t('A field that is gone')] as const] : []), ...fitting.map((field) => [field.id, field.name] as const),
      ]} />
    </Setting>
  );
}

/** Only what the author asked for is offered, and nothing of it is on by itself. */
function Rights({ base, need, table, chosen, onChange }: { base: BaseDescription; need: TableNeed; table: TableDescription; chosen: Source; onChange: ChangeSource }) {
  const { source } = chosen;
  const set = (changes: Partial<typeof source>): void => { onChange((now) => ({ ...now, source: { ...now.source, ...changes } }), t('the change of what the extension may do')); };
  const writes = need.may.includes('update') || need.may.includes('create');
  const shown = source.fields.flatMap((one) => { const field = table.fields.find(({ id }) => id === one.fieldId); return field && one.shown && (isWritable(field) || one.editable) ? [{ field, one }] : []; });
  if (need.may.length === 0) return <p className={styles['soft']}>{t('It only reads here.')}</p>;
  return (
    <fieldset className={styles['rights']}>
      <legend>{t('What it may do|extension')}</legend>
      <p className={styles['soft']}>{t('It asks for this. Without it, it can only read. And nobody can do more through it than they may do anyway.')}</p>
      {need.may.includes('create') && <Check checked={source.allowCreate} onChange={(allowCreate) => { set({ allowCreate }); }}>{t('Add records')}</Check>}
      {need.may.includes('delete') && <Check checked={source.allowDelete} onChange={(allowDelete) => { set({ allowDelete }); }}>{t('Delete records')}</Check>}
      {writes && shown.map(({ field, one }) => (
        <Writable key={field.id} base={base} field={field} one={one} onListed={(changes, topic) => {
          onChange((now) => ({ ...now, source: { ...now.source, fields: now.source.fields.map((other) => (other.fieldId === field.id ? { ...other, ...changes } : other)) } }), t('the change of a field'), topic); }} />
      ))}
    </fieldset>
  );
}
type Listed = Source['source']['fields'][number];
function Writable({ base, field, one, onListed }: { base: BaseDescription; field: FieldDescription; one: Listed; onListed: (changes: Partial<Listed>, topic?: string) => void }) {
  const linked = field.type === 'link' ? base.tables.find(({ id }) => id === field.options.tableId) : undefined;
  return (
    <>
      <Check checked={one.editable} onChange={(editable) => { onListed({ editable }); }}>{t('Change “{name}”', { name: field.name })}</Check>
      {one.editable && linked && (
        <div className={styles['choices']}>
          <strong>{t('Records of {table} that can be chosen', { table: linked.name })}</strong>
          <Conditions base={base} table={linked} filter={one.linkChoices} none={t('None yet. Add a condition that says which ones.')} onChange={(linkChoices) => { onListed({ linkChoices }, `choices ${field.id}` /* no text */); }} />
        </div>
      )}
    </>
  );
}
