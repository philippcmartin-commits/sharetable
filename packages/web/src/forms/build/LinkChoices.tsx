import { useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, FormField, Id } from '@toastable/shared';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { Button } from '../../parts/Button.tsx';
import { Select } from '../../parts/Select.tsx';
import { Setting } from '../../structure/settings/Setting.tsx';
import { ALL_RECORDS, besideFields, choiceOf, filterOf } from './questions.ts';
import styles from './Settings.module.css';

interface Props { base: BaseDescription; field: Extract<FieldDescription, { type: 'link' }>; question: FormField; onChange: (question: FormField) => void }
/** Which records of the other table can be chosen, and what is said about each. By link nothing of it happens before the builder has decided. */
export function LinkChoices({ base, field, question, onChange }: Props) {
  const [isNarrowing, setNarrowing] = useState(false);
  const linked = base.tables.find(({ id }) => id === field.options.tableId);
  if (!linked) return <div className={styles['part']}><h3>{t('Which records may be chosen?')}</h3><p>{t('You can\'t see the table that this field links to.')}</p></div>;
  const saved = choiceOf(question);
  const choice = saved === 'all' && !isNarrowing ? 'all' : saved === 'some' || isNarrowing ? 'some' : 'none';
  const set = (linkChoices: FormField['linkChoices']): void => { onChange({ ...question, linkChoices }); };
  const table = linked.name;
  const way = (id: typeof choice, label: string, more: string, onChoose: () => void) => (
    <label><input type="radio" name={`records-${field.id}`} checked={choice === id} onChange={onChoose} /><span>{label}<small>{more}</small></span></label>
  );
  return (
    <div className={styles['part']}>
      <fieldset className={styles['ways']}>
        <legend>{t('Which records may be chosen?')}</legend>
        {way('all', t('All records'), t('By link, strangers can search and read the names of everything in {table}, also of what is added later.', { table }), () => { setNarrowing(false); set(ALL_RECORDS); })}
        {way('some', t('Only some'), t('Conditions say which. By link, strangers can search and read the names of those.'), () => { setNarrowing(true); set(null); })}
        {way('none', t('Not decided yet'), t('People of the base choose from what they can see. By link, and on a page of an interface, the question is left out.'), () => { setNarrowing(false); set(null); })}
      </fieldset>
      {choice === 'some' && (
        <FilterEditor key={question.fieldId} base={base} table={linked} mayUseMe={false} filter={filterOf(question.linkChoices)} none={t('No condition yet. Until there is one, the question is left out by link.')}
          onChange={(filter) => { setNarrowing(true); set(filter); }} />
      )}
      <p>{field.options.single ? t('One record can be chosen. That is a setting of the field “{name}”.', { name: field.name }) : t('Several records can be chosen. That is a setting of the field “{name}”.', { name: field.name })}</p>
      <Beside table={linked} question={question} onChange={onChange} />
    </div>
  );
}
/** One more field beside the name. Strangers get to read it, so it takes a second click. */
function Beside({ table, question, onChange }: Pick<Props, 'question' | 'onChange'> & { table: BaseDescription['tables'][number] }) {
  const [asked, setAsked] = useState<Id<'field'> | null>(null);
  const fields = besideFields(table);
  const shown = question.linkShows;
  if (fields.length === 0 && !shown) return null;
  const nameOf = (id: Id<'field'>): string => fields.find((field) => field.id === id)?.name ?? t('Deleted field');
  const gone = shown && !fields.some(({ id }) => id === shown) ? [[shown, t('Deleted field')] as const] : [];
  const options: (readonly [Id<'field'> | '', string])[] = [['', t('Nothing')], ...gone, ...fields.map(({ id, name }) => [id, name] as const)];
  const show = (id: Id<'field'> | null): void => { const { linkShows: _, ...rest } = question; setAsked(null); onChange(id === null ? rest : { ...rest, linkShows: id }); };
  return (
    <>
      <Setting label={t('Shown beside the name')} hint={t('Helps to tell two records with the same name apart.')}>
        <Select<Id<'field'> | ''> label={t('Shown beside the name')} value={asked ?? shown ?? ''} options={options}
          onChange={(id) => { if (id === '' || id === shown) show(id || null); else setAsked(id); }} />
      </Setting>
      {asked && (
        <div role="alert" className={styles['notice']}>
          <p>{t('Whoever fills in the form, by link also strangers, can then read “{field}” of every record that may be chosen. If a rule hides it from anybody, it isn\'t shown by link.', { field: nameOf(asked) })}</p>
          <div className={styles['clearable']}><Button onClick={() => { show(asked); }}>{t('Show “{field}”', { field: nameOf(asked) })}</Button><Button look="quiet" onClick={() => { setAsked(null); }}>{t('Cancel')}</Button></div>
        </div>
      )}
    </>
  );
}
