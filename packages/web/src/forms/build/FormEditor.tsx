import { useState } from 'react';
import { list, pictureAddress, shownLook, t } from '@toastable/shared';
import type { BaseDescription, FormConfig, FormField, Id, TableDescription } from '@toastable/shared';
import { styleOf } from '../../look/style.ts';
import { Banner, Logo } from '../../looks/LookPictures.tsx';
import type { LookPlace } from '../../looks/PictureField.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useMedia } from '../../parts/useMedia.ts';
import { RichText } from '../../parts/RichText.tsx';
import { useDragOrder } from '../../shell/useDragOrder.ts';
import { AddQuestions } from './AddQuestions.tsx';
import { FormSettings } from './FormSettings.tsx';
import { QuestionCard } from './QuestionCard.tsx';
import { movedQuestion, newQuestion, waitingFor } from './questions.ts';
import { QuestionSettings } from './QuestionSettings.tsx';
import styles from './FormEditor.module.css';

type FieldId = Id<'field'>;
/** Building a form: how it will look, and beside it the settings of what is chosen. The same for a view and for a page; whoever shows it saves what `onChange` says. */
export function FormEditor({ base, table, place = table.id, config, onChange }: {
  base: BaseDescription; table: TableDescription; /** What decides who may bring pictures: the interface for its pages. */ place?: LookPlace; config: FormConfig;
  onChange: (changes: Partial<FormConfig>) => void;
}) {
  const [chosenId, setChosen] = useState<FieldId | null>(null);
  const [said, setSaid] = useState('');
  const isNarrow = useMedia('(max-width: 999px)');
  const { fields } = config;
  const fieldOf = (id: FieldId) => table.fields.find((field) => field.id === id);
  const nameOf = (id: FieldId): string => fields.find(({ fieldId }) => fieldId === id)?.label || fieldOf(id)?.name || t('a deleted field');
  const chosen = fields.find(({ fieldId }) => fieldId === chosenId);
  const chosenField = chosen && fieldOf(chosen.fieldId);

  const move = (id: FieldId, before: FieldId | null): void => {
    const moved = movedQuestion(fields, id, before);
    if ('inTheWay' in moved) { const { condition, needs } = moved.inTheWay; say(t('“{name}” is only asked depending on “{other}”, so it has to come after it.', { name: nameOf(condition), other: nameOf(needs) }),
      { bad: true, topic: 'order' }); return; }
    onChange({ fields: moved.fields });
    setSaid(t('{name}: place {place} of {count}', { name: nameOf(id), place: moved.fields.findIndex(({ fieldId }) => fieldId === id) + 1, count: moved.fields.length }));
  };
  const remove = (id: FieldId): void => {
    const waiting = waitingFor(fields, id);
    if (waiting.length > 0) {
      const values = { name: nameOf(id), questions: list(waiting.map(({ fieldId }) => t('“{name}”', { name: nameOf(fieldId) }))) };
      say(waiting.length === 1 ? t('“{name}” decides whether {questions} is asked. Change that first.', values) : t('“{name}” decides whether {questions} are asked. Change that first.', values), { bad: true, topic: 'order' });
      return;
    }
    onChange({ fields: fields.filter(({ fieldId }) => fieldId !== id) });
    setSaid(t('{name} is not in the form any more', { name: nameOf(id) }));
    if (chosenId === id) setChosen(null);
  };
  const add = (ids: readonly FieldId[]): void => {
    onChange({ fields: [...fields, ...ids.map(newQuestion)] });
    setSaid(ids.length === 1 && ids[0] ? t('{name} is in the form', { name: nameOf(ids[0]) }) : t('{count} questions are in the form', { count: ids.length }));
    if (ids.length === 1) setChosen(ids[0] ?? null);
  };
  const change = (next: FormField): void => { onChange({ fields: fields.map((field) => (field.fieldId === next.fieldId ? next : field)) }); };
  const look = shownLook(config.look ?? {}, (id) => pictureAddress(base.id, id));
  const drag = useDragOrder(fields.map(({ fieldId }) => fieldId), move);
  const settings = chosen && chosenField
    ? <QuestionSettings key={chosen.fieldId} base={base} table={table} fields={fields} question={chosen} field={chosenField} onRemove={() => { remove(chosen.fieldId); }}
      onChange={change} />
    : <FormSettings base={base} place={place} config={config} example={table.fields.find(({ id }) => id === (fields[0]?.fieldId ?? table.primaryFieldId))?.name ?? t('Name')} onChange={onChange} />;
  const isForm = !chosen || !chosenField;
  return (
    <div className={styles['editor']}>
      <div className={styles['form']} style={config.look && styleOf(look, { isBehindCard: true })} data-width={look.width}>
        <div className={styles['head']} data-chosen={isForm || undefined} onClick={() => { setChosen(null); }}>
          {look.banner && <div className={styles['top']}><Banner look={look} /></div>}
          <Logo look={look} />
          <h2>{config.title || t('Form without a title')}</h2>
          {config.intro && <RichText text={config.intro} />}
          <button type="button" aria-pressed={isForm} onClick={() => { setChosen(null); }}>{t('Title, texts and button')}</button>
        </div>
        {isNarrow && isForm && <div className={styles['inside']}>{settings}</div>}
        {fields.length === 0 && <p className={styles['empty']}>{t('Nobody is asked for anything yet. Add the first question below.')}</p>}
        <ol aria-label={t('Questions')}>
          {fields.map((question, index) => (
            <li key={question.fieldId}>
              <div {...drag(question.fieldId, true)}>
                <QuestionCard base={base} table={table} fields={fields} question={question} field={fieldOf(question.fieldId)} isChosen={question.fieldId === chosenId} onChoose={() => { setChosen(question.fieldId); }} onChange={change}
                  onUp={index > 0 ? () => { move(question.fieldId, fields[index - 1]?.fieldId ?? null); } : null}
                  onDown={index < fields.length - 1 ? () => { move(question.fieldId, fields[index + 2]?.fieldId ?? null); } : null} onRemove={() => { remove(question.fieldId); }} />
              </div>
              {isNarrow && question.fieldId === chosenId && <div className={styles['inside']}>{settings}</div>}
            </li>
          ))}
        </ol>
        <AddQuestions table={table} fields={fields} onAdd={add} />
      </div>
      {!isNarrow && <aside className={styles['beside']} aria-label={t('Settings')}>{settings}</aside>}
      <p role="status" className="unseen">{said}</p>
    </div>
  );
}
