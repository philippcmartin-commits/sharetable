import { t } from '@toastable/shared';
import { placeOf } from '../../fields/moments.ts';
import type { Answer } from './answers.ts';
import type { InputProps } from './QuestionInput.tsx';
import styles from './Question.module.css';

type Day = Extract<Answer, { as: 'day' }>;
/** A day, and a time with it where the field has one, with the calendar of the device. */
export function DayInput({ answer, hasTime, timeZone, ids: { id, ...ids }, onWrite }: Pick<InputProps, 'ids' | 'onWrite'> & { answer: Day; hasTime: boolean; timeZone: string }) {
  // An input with half a date says that it is empty. Only its `validity` tells, and without any event of its own.
  const note = (target: HTMLInputElement): void => {
    const frame = target.closest('[data-day]') ?? target;
    const isHalf = [target, ...frame.querySelectorAll('input')].some(({ validity }) => validity.badInput);
    const { day, time } = answer;
    const next: Day = { as: 'day', day, time, [target.type === 'date' ? 'day' : 'time']: target.value, isHalf };
    if (next.day !== answer.day || next.time !== answer.time || next.isHalf !== answer.isHalf) onWrite(next);
  };
  const events = {
    onChange: ({ target }: { target: HTMLInputElement }): void => { note(target); },
    onKeyUp: ({ currentTarget }: { currentTarget: HTMLInputElement }): void => { note(currentTarget); },
    onBlur: ({ currentTarget }: { currentTarget: HTMLInputElement }): void => { note(currentTarget); },
  };
  const isElsewhere = hasTime && Intl.DateTimeFormat().resolvedOptions().timeZone !== timeZone;
  return (
    <>
      <div className={styles['day']} data-day="">
        <input {...ids} {...events} id={id} type="date" max="9999-12-31" className={styles['input']} value={answer.day} {...(hasTime ? { 'aria-label': t('Date') } : {})} />
        {hasTime && <input {...ids} {...events} type="time" className={styles['input']} value={answer.time} aria-label={t('Time')} />}
      </div>
      {isElsewhere && <p className={styles['soft']}>{t('The time in {place} is meant.', { place: placeOf(timeZone) })}</p>}
    </>
  );
}
