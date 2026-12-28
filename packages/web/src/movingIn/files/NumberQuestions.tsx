import { t } from '@sharetable/shared';
import { numberMeanings } from '../../importing/numberMeanings.ts';
import { Kinds } from '../Kinds.tsx';
import type { NumberQuestion } from './sheets.ts';
import styles from '../MovingIn.module.css';

/** Asked and never guessed: a wrong answer makes every number a thousand times too large or too small. */
export function NumberQuestions({ questions, onAnswer }: { questions: readonly NumberQuestion[]; onAnswer: (question: NumberQuestion, decimal: ',' | '.') => void }) {
  if (questions.length === 0) return null;
  return (
    <section className={styles['part']} aria-label={t('Numbers that can mean two things')}>
      <h3>{t('Numbers that can mean two things')}</h3>
      <p className={styles['text']}>{t('Nothing in these columns says whether the comma or point stands before decimals or between thousands. If they are no amounts at all, choose “Text” as the type of the column.')}</p>
      {questions.map((question) => {
        const { file, source, table, heading, example, others, answer } = question;
        return (
          <Kinds<',' | '.'> key={`${file} ${source}`} name={`number-${file}-${source}`} value={answer} legend={t('What does {value} mean in “{column}” of “{table}”?', { value: example, column: heading, table })}
            onChange={(decimal) => { onAnswer(question, decimal); }}
            kinds={numberMeanings(example).map(({ decimal, title, text }) => ({ kind: decimal, title, text: decimal === others ? t('{text}. That fits the other columns of this file', { text }) : text }))} />
        );
      })}
    </section>
  );
}
