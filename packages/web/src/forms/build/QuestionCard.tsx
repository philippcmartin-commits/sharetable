import { t } from '@toastable/shared';
import type { BaseDescription, FieldDescription, FormConfig, FormField, TableDescription } from '@toastable/shared';
import { Button, IconButton } from '../../parts/Button.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { firstAnswer } from '../fill/answers.ts';
import { Question } from '../fill/Question.tsx';
import { ALL_RECORDS, asQuestion, needsChoice, problemOf } from './questions.ts';
import styles from './QuestionCard.module.css';

const NOBODY = { search: () => Promise.resolve({ choices: [], more: false }), people: () => Promise.resolve([]) };
/** One question in the form that is being built, as it will look. A click opens its settings. */
export function QuestionCard({ base, table, fields, question, field, isChosen, onChoose, onChange, onUp, onDown, onRemove }: {
  base: BaseDescription; table: TableDescription; fields: FormConfig['fields']; question: FormField; field: FieldDescription | undefined; isChosen: boolean;
  onChoose: () => void; onChange: (question: FormField) => void; /** null: it is the first or the last. */ onUp: (() => void) | null; onDown: (() => void) | null; onRemove: () => void;
}) {
  const name = question.label || field?.name || t('Deleted field');
  const problem = problemOf(fields, question, table, base);
  const shown = field && asQuestion(field, field.type === 'link' || field.type === 'singleUser' || field.type === 'multiUser' ? { ...question, defaultValue: undefined } : question);
  const signs = [!question.asked && t('Always written, not asked'), question.showIf && t('Only asked if a condition is true')].filter((sign) => sign !== false && sign !== null);
  return (
    <div className={styles['card']} data-chosen={isChosen || undefined} data-fixed={!question.asked || undefined} onClick={onChoose}>
      <div inert className={styles['look']}>
        {shown ? <Question question={shown} answer={firstAnswer(shown, base.timeZone)} problem={undefined} timeZone={base.timeZone} way={NOBODY} onWrite={() => {}}
          files={{ mostBytes: 0, onAdd: () => {}, onTakeOut: () => {}, onTryAgain: () => {} }} /> : <p>{name}</p>}
      </div>
      {signs.map((sign) => <p key={sign} className={styles['sign']}>{sign}</p>)}
      {problem && <p className={styles['problem']}>{problem}</p>}
      {!problem && needsChoice(question, field) && (
        <div role="group" aria-label={t('Which records may be chosen?')} className={styles['choice']} onClick={(event) => { event.stopPropagation(); }}>
          <p><strong>{t('Which records may be chosen?')}</strong> {t('Until you say so, this question is left out by link and on pages of interfaces.')}</p>
          <Button onClick={() => { onChange({ ...question, linkChoices: ALL_RECORDS }); onChoose(); }}>{t('All records')}</Button><Button look="quiet" onClick={onChoose}>{t('Only some…')}</Button>
        </div>
      )}
      <div className={styles['tools']} onClick={(event) => { event.stopPropagation(); }}>
        {field && <IconButton icon="gear" label={t('Settings of {name}', { name })} pressed={isChosen} onClick={onChoose} />}
        <MenuButton label={t('More about {name}', { name })} items={[
          { label: t('Move up'), icon: 'arrowUp', why: onUp ? undefined : t('It is the first one'), onSelect: () => { onUp?.(); } },
          { label: t('Move down'), icon: 'arrowDown', why: onDown ? undefined : t('It is the last one'), onSelect: () => { onDown?.(); } },
          { label: t('Take out of the form'), icon: 'cross', line: true, onSelect: onRemove },
        ]} />
      </div>
    </div>
  );
}
