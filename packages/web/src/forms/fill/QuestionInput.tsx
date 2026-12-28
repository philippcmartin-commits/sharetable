import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription, FormQuestion, Id } from '@sharetable/shared';
import { ListEditor } from '../../fields/editors/ListEditor.tsx';
import { RatingEditor } from '../../fields/editors/RatingEditor.tsx';
import type { CellEditorProps } from '../../fields/types.ts';
import type { Choice } from '../../parts/ChoiceList.tsx';
import { blankAnswer, labelOf, lookOfQuestion } from './answers.ts';
import type { Answer } from './answers.ts';
import { DayInput } from './DayInput.tsx';
import { FilesInput } from './FilesInput.tsx';
import type { FilesProps } from './FilesInput.tsx';
import type { FormWay, Named } from './way.ts';
import styles from './Question.module.css';

export interface InputProps {
  question: FormQuestion; answer: Answer | undefined; timeZone: string; way: Pick<FormWay, 'search' | 'people'>; files: Omit<FilesProps, 'files' | 'label' | 'ids'>;
  /** What ties the control to its name, help and problem. */ ids: { id: string; 'aria-describedby': string | undefined; 'aria-invalid': true | undefined };
  onWrite: (answer: Answer) => void;
}
const KEYBOARDS = { url: { type: 'url', autoComplete: 'url' }, email: { type: 'email', autoComplete: 'email' }, phone: { type: 'tel', autoComplete: 'tel' } } as const;

/** The input for one question, by the type of its field. */
export function QuestionInput({ question, answer = blankAnswer(question), timeZone, way, files, ids, onWrite }: InputProps) {
  const { field } = question;
  switch (answer.as) {
    case 'text': {
      const props = { ...ids, className: styles['input'], value: answer.text, 'aria-required': question.required || undefined };
      if (field.type === 'longText') return <textarea {...props} rows={4} onChange={({ target }) => { onWrite({ as: 'text', text: target.value }); }} />;
      const more = field.type === 'url' || field.type === 'email' || field.type === 'phone' ? KEYBOARDS[field.type] : field.type === 'text' ? {} : { inputMode: 'decimal', autoComplete: 'off' } as const;
      return <input {...props} {...more} onChange={({ target }) => { onWrite({ as: 'text', text: target.value }); }} />;
    }
    case 'tick': return <input {...ids} type="checkbox" className={styles['box']} checked={answer.isOn} aria-required={question.required || undefined} onChange={({ target }) => { onWrite({ as: 'tick', isOn: target.checked }); }} />;
    case 'stars': return <RatingEditor {...editorProps(question, timeZone)} value={answer.stars} onSave={(stars) => { onWrite({ as: 'stars', stars: Number(stars) }); }} />;
    case 'day': return <DayInput answer={answer} hasTime={field.type === 'dateTime'} timeZone={(field.type === 'dateTime' ? field.options.timeZone : null) ?? timeZone} ids={ids} onWrite={onWrite} />;
    case 'files': return <FilesInput {...files} files={answer.files} label={labelOf(question)} ids={ids} />;
    case 'chosen': return <ChosenInput question={question} chosen={answer.chosen} timeZone={timeZone} way={way} onWrite={onWrite} />;
  }
}
/** The editors of the app want to know more of a field than a form tells. What they use of it is here. */
const editorProps = (question: FormQuestion, timeZone: string): Omit<CellEditorProps, 'onSave'> => ({
  field: { ...question.field, name: labelOf(question) } as unknown as FieldDescription, look: lookOfQuestion(question, timeZone), value: null, start: null, place: 'record', onClose: () => {},
});

function ChosenInput({ question, chosen, timeZone, way, onWrite }: Pick<InputProps, 'question' | 'timeZone' | 'way' | 'onWrite'> & { chosen: readonly Named[] }) {
  const { field, fieldId } = question;
  const isLink = field.type === 'link';
  const isPerson = field.type === 'singleUser' || field.type === 'multiUser';
  const found = useFound(isLink ? fieldId : null, way);
  const people = usePeople(isPerson, way);
  if (isLink && !question.hasChoices) return <p className={styles['soft']}>{t('There is nothing to choose from at the moment.')}</p>;
  const options: readonly Choice[] = field.type === 'singleSelect' || field.type === 'multiSelect' ? field.options.options.map(({ id, name, color }) => ({ id, name, hue: color }))
    : isPerson ? people ?? [] : found.text ? found.choices : chosen;
  // A choice of before stays in the list, so that it can be taken back.
  const choices = isPerson ? [...chosen.filter(({ id }) => !options.some((one) => one.id === id)), ...options] : options;
  return (
    <div data-place="record" className={styles['editor']}>
      <ListEditor {...editorProps(question, timeZone)} many={field.type === 'multiSelect' || field.type === 'multiUser' || (isLink && !field.options.single)} chosen={chosen.map(({ id }) => id)}
        choices={choices} isLoading={isLink ? found.isLoading : isPerson && people === null} asObjects {...(isLink ? { note: found.note, onSearch: found.search } : {})}
        onSave={(value) => { onWrite({ as: 'chosen', chosen: value === null ? [] : [value].flat() as Named[] }); }} />
    </div>
  );
}

const FEWEST_LETTERS = 2;
/** Records for a link, found by the letters somebody types. The server gives nothing without them. */
function useFound(fieldId: Id<'field'> | null, way: InputProps['way']) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ text: string; choices: readonly Named[]; note: string | undefined } | null>(null);
  const wanted = text.trim();
  useEffect(() => {
    if (fieldId === null || wanted.length < FEWEST_LETTERS) return undefined;
    let isOpen = true;
    const show = (choices: readonly Named[], note?: string): void => { if (isOpen) setFound({ text: wanted, choices, note }); };
    const timer = setTimeout(() => {
      way.search(fieldId, wanted.slice(0, 100)).then(({ choices, more }) => { show(choices, more ? t('There are more. Type more letters to find them.') : undefined); },
        (error: unknown) => { show([], error instanceof Error ? error.message : undefined); });
    }, 250);
    return () => { isOpen = false; clearTimeout(timer); };
  }, [fieldId, way, wanted]);
  const isShort = wanted.length < FEWEST_LETTERS;
  const isThere = !isShort && found?.text === wanted;
  return { text: wanted, choices: isThere ? found.choices : [], isLoading: !isShort && !isThere, note: isShort ? t('Type at least two letters to search.') : isThere ? found.note : undefined, search: setText };
}
function usePeople(isAsked: boolean, way: InputProps['way']): readonly Named[] | null {
  const [people, setPeople] = useState<readonly Named[] | null>(null);
  useEffect(() => {
    if (!isAsked) return undefined;
    let isOpen = true;
    way.people().then((all) => { if (isOpen) setPeople(all); }, () => { if (isOpen) setPeople([]); });
    return () => { isOpen = false; };
  }, [isAsked, way]);
  return people;
}
