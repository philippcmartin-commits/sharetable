import { t } from '@sharetable/shared';
import { Kinds } from '../Kinds.tsx';
import { meaningsOf } from './sheets.ts';
import type { DayQuestion } from './sheets.ts';
import styles from '../MovingIn.module.css';

/** Asked and never guessed: a wrong order would give wrong days without anybody noticing. */
export function DayQuestions({ questions, onAnswer }: { questions: readonly DayQuestion[]; onAnswer: (question: DayQuestion, dayFirst: boolean) => void }) {
  if (questions.length === 0) return null;
  return (
    <section className={styles['part']} aria-label={t('Dates that can mean two days')}>
      <h3>{t('Dates that can mean two days')}</h3>
      <p className={styles['text']}>{t('Nothing in these columns says whether the day or the month stands first. You know where the file comes from.')}</p>
      {questions.map((question) => {
        const { file, source, table, heading, example, answer } = question;
        const { value, dayFirst, monthFirst } = meaningsOf(example);
        return (
          <Kinds<'day' | 'month'> key={`${file} ${source}`} name={`day-${file}-${source}`} value={answer === null ? null : answer ? 'day' : 'month'}
            legend={example === null ? t('What does a date like {value} mean in “{column}” of “{table}”?', { value, column: heading, table })
              : t('What does {value} mean in “{column}” of “{table}”?', { value, column: heading, table })}
            kinds={[{ kind: 'day', title: dayFirst, text: t('The day stands first') }, { kind: 'month', title: monthFirst, text: t('The month stands first') }]} onChange={(kind) => { onAnswer(question, kind === 'day'); }} />
        );
      })}
    </section>
  );
}
