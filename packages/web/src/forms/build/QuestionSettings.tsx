import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, FormConfig, FormField, TableDescription } from '@sharetable/shared';
import { isWritable } from '../../fields/fieldTypes.ts';
import { FilterEditor } from '../../filter/FilterEditor.tsx';
import { Button } from '../../parts/Button.tsx';
import { Labelled, TextField } from '../../parts/TextField.tsx';
import { Check } from '../../structure/settings/Setting.tsx';
import { filterOf, problemOf, tableBefore } from './questions.ts';
import styles from './Settings.module.css';
import { ValueChoice } from './ValueChoice.tsx';

interface Props {
  base: BaseDescription; table: TableDescription; fields: FormConfig['fields']; question: FormField; field: FieldDescription; onChange: (question: FormField) => void; onRemove: () => void;
}
/** Everything about one question. */
export function QuestionSettings({ base, table, fields, question, field, onChange, onRemove }: Props) {
  // Filling in without asking needs a value first. Until there is one, the question stays as it was.
  const [isChoosing, setChoosing] = useState(false);
  const isAsked = question.asked && !isChoosing;
  const change = (changes: Partial<FormField>): void => { onChange({ ...question, ...changes }); };
  const without = <K extends 'label' | 'defaultValue'>(key: K): Omit<FormField, K> => { const { [key]: _, ...rest } = question; return rest; };
  const problem = problemOf(fields, question, table, base);
  const mayFill = isWritable(field) && field.type !== 'attachment';
  const fix = (value: unknown): void => {
    if (value === undefined) { setChoosing(true); onChange({ ...without('defaultValue'), asked: true } as FormField); return; }
    setChoosing(false);
    change({ asked: false, required: false, showIf: null, defaultValue: value });
  };
  // What was always written is no suggestion: those who fill in the form were never meant to see it.
  const ask = (): void => { setChoosing(false); if (!question.asked) onChange({ ...without('defaultValue'), asked: true } as FormField); };
  const suggest = (value: unknown): void => { if (value === undefined) onChange(without('defaultValue') as FormField); else change({ defaultValue: value }); };
  const fixNow = (): void => { if (question.defaultValue === undefined) setChoosing(true); else fix(question.defaultValue); };
  return (
    <section className={styles['settings']} aria-label={t('Settings of {name}', { name: field.name })}>
      <h2>{question.label || field.name}</h2>
      {problem && <p role="status" className={styles['notice']}>{problem}</p>}
      <TextField label={t('Question')} value={question.label ?? ''} placeholder={field.name} maxLength={255} autoComplete="off"
        hint={t('Without one it is called “{name}”, like the field.', { name: field.name })}
        onChange={(label) => { if (label) change({ label }); else onChange(without('label') as FormField); }} />
      <Labelled label={t('Help')}>{(ids) => <textarea {...ids} className={styles['text']} rows={2} maxLength={2000} value={question.help} onChange={({ target }) => { change({ help: target.value }); }} />}</Labelled>
      <fieldset className={styles['ways']}>
        <legend>{t('Who fills it in')}</legend>
        <label><input type="radio" name={`way-${field.id}`} checked={isAsked} onChange={() => { ask(); }} />{t('Ask for it')}</label>
        <label><input type="radio" name={`way-${field.id}`} checked={!isAsked} disabled={!mayFill} onChange={fixNow} />{t('Always write the same, without asking')}</label>
        {!mayFill && <p>{field.type === 'attachment' ? t('Files can only be asked for.') : t('You can\'t change this field, so you can\'t decide its value.')}</p>}
      </fieldset>
      {isAsked ? (
        <>
          <Check checked={question.required} onChange={(required) => { change({ required }); }} hint={field.type === 'checkbox' ? t('Then the box has to be ticked.') : undefined}>{t('It needs an answer')}</Check>
          {field.type !== 'attachment' && (
            <div className={styles['part']}><h3>{t('Suggested answer')}</h3><p>{t('It is filled in at first and can be changed. Without one, the question begins with the default value of the field.')}</p>
              <ValueChoice key={field.id} base={base} field={field} value={question.defaultValue} onChange={suggest} /></div>
          )}
          {field.type === 'link' && <LinkChoices {...{ base, field, question }} onChange={change} />}
          <Condition {...{ base, table, fields, question }} onChange={change} />
        </>
      ) : (
        <div className={styles['part']}><h3>{t('Value')}</h3><p>{isChoosing ? t('Choose what is written. Until then the question is asked.') : t('Nobody who fills in the form learns of it.')}</p>
          <ValueChoice key={field.id} base={base} field={field} value={question.asked ? undefined : question.defaultValue} onChange={fix} /></div>
      )}
      <div><Button look="quiet" icon="trash" onClick={onRemove}>{t('Take it out of the form')}</Button></div>
    </section>
  );
}
type Changing = Pick<Props, 'base' | 'question'> & { onChange: (changes: Partial<FormField>) => void };
function Condition({ base, table, fields, question, onChange }: Changing & Pick<Props, 'table' | 'fields'>) {
  const before = tableBefore(table, fields, question.fieldId);
  return (
    <div className={styles['part']}>
      <h3>{t('Ask only if')}</h3>
      {before.fields.length === 0 && !question.showIf ? <p>{t('This is the first question, so there is no answer yet that could decide it.')}</p>
        : <FilterEditor key={question.fieldId} base={base} table={before} mayUseMe={false} filter={filterOf(question.showIf)} none={t('It is always asked.')} onChange={(showIf) => { onChange({ showIf }); }} />}
    </div>
  );
}
function LinkChoices({ base, field, question, onChange }: Changing & { field: Extract<FieldDescription, { type: 'link' }> }) {
  const linked = base.tables.find(({ id }) => id === field.options.tableId);
  return (
    <div className={styles['part']}>
      <h3>{t('Which records can be chosen')}</h3>
      {!question.linkChoices && <p>{t('By link, and on a page of an interface, this is only asked when you say here which records can be chosen. Strangers can then search their names.')}</p>}
      {linked ? (
        <FilterEditor key={question.fieldId} base={base} table={linked} mayUseMe={false} filter={filterOf(question.linkChoices)} none={t('People of the base choose from all records they can see.')}
          onChange={(linkChoices) => { onChange({ linkChoices }); }} />
      ) : <p>{t('You can\'t see the table that this field links to.')}</p>}
    </div>
  );
}
