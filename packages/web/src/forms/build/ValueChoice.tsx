import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, FieldDescription } from '@sharetable/shared';
import { PeoplePicker, RecordPicker } from '../../filter/Pickers.tsx';
import { Button } from '../../parts/Button.tsx';
import { firstAnswer, readAnswer } from '../fill/answers.ts';
import { QuestionInput } from '../fill/QuestionInput.tsx';
import { asQuestion } from './questions.ts';
import styles from './Settings.module.css';

const NOBODY = { search: () => Promise.resolve({ choices: [], more: false }), people: () => Promise.resolve([]) };
const NO_FILES = { mostBytes: 0, onAdd: () => {}, onTakeOut: () => {}, onTryAgain: () => {} };
const idsOf = (value: unknown): string[] => [value ?? []].flat().map((one) => (typeof one === 'object' && one !== null && 'id' in one ? String(one.id) : String(one)));

const Clearable = ({ has, onClear, children }: { has: boolean; onClear: () => void; children: ReactNode }) => <div className={styles['clearable']}>{children}{has && <Button look="quiet" onClick={onClear}>{t('Clear')}</Button>}</div>;

/** A value for a field that the builder chooses: an answer to suggest, what is always written, or what new records begin with. undefined: none. `onProblem`: what stands there can't be read, and `onChange` isn't called for it. */
export function ValueChoice({ base, field, label = t('Value for {name}', { name: field.name }), value, onChange, onProblem }: {
  base: BaseDescription; field: FieldDescription; label?: string; value: unknown; onChange: (value: unknown) => void; onProblem?: (problem: string | null) => void;
}) {
  const question = asQuestion(field, { help: '', required: false, defaultValue: value });
  const [answer, setAnswer] = useState(() => firstAnswer(question, base.timeZone));
  const [problem, setProblem] = useState<string | null>(null);
  const has = idsOf(value).length > 0;
  const clear = (): void => { onChange(undefined); };
  if (field.type === 'link') {
    return <Clearable has={has} onClear={clear}><RecordPicker base={base} tableId={field.options.tableId} many={!field.options.single} chosen={idsOf(value)} onChange={(ids) => { onChange(ids.length > 0 ? ids : undefined); }} /></Clearable>;
  }
  if (field.type === 'singleUser' || field.type === 'multiUser') {
    const many = field.type === 'multiUser';
    return <Clearable has={has} onClear={clear}><PeoplePicker baseId={base.id} many={many} value={many ? idsOf(value) : idsOf(value)[0]} mayUseMe={false} onChange={onChange} /></Clearable>;
  }
  return (
    <div className={styles['value']} role="group" aria-label={label}>
      <QuestionInput question={question} answer={answer} timeZone={base.timeZone} way={NOBODY} files={NO_FILES} ids={{ id: `value-${field.id}`, 'aria-describedby': undefined, 'aria-invalid': problem ? true : undefined }}
        onWrite={(next) => {
          setAnswer(next);
          const read = readAnswer(question, next, base.timeZone);
          const wrong = 'problem' in read ? read.problem : null;
          setProblem(wrong);
          onProblem?.(wrong);
          if ('cell' in read) onChange(read.cell ?? undefined);
        }} />
      {problem && <p role="alert" className={styles['bad']}>{problem}</p>}
    </div>
  );
}
