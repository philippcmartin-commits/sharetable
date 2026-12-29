import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import { Button } from '../../parts/Button.tsx';
import { Banner, Logo } from '../../looks/LookPictures.tsx';
import { RichText } from '../../parts/RichText.tsx';
import { useStore } from '../../state/store.ts';
import { askedNow } from './asking.ts';
import type { Filling } from './Filling.ts';
import { Question } from './Question.tsx';
import type { FormWay } from './way.ts';
import styles from './FormFill.module.css';

/**
 * A form to fill in, the same for people of the base, of an interface and by link. `filling` keeps what is written. `isTrial`: only to look at.
 * `children`: more inside the form, before its button.
 */
export function FormFill({ filling, way, isTrial = false, children }: { filling: Filling; way: FormWay; isTrial?: boolean; children?: ReactNode }) {
  const { answers, problems, wrong, look, isBusy, isSent } = useStore(filling.state);
  const { form } = filling;
  const page = useRef<HTMLDivElement>(null);
  const { asked } = askedNow(form, answers, Date.now());
  useEffect(() => {
    const question = look && page.current?.querySelector(`[data-question="${look.fieldId}"]`);
    const control = question?.querySelector<HTMLElement>('input, textarea, button, [tabindex="0"]'); // no text
    control?.focus({ preventScroll: true });
    question?.scrollIntoView({ block: 'center' });
  }, [look]);
  // What had the focus is gone or can't be used, so whoever listens hears what happened.
  useEffect(() => { if (isSent || wrong) page.current?.querySelector<HTMLElement>('[data-news]')?.focus(); }, [isSent, wrong]);

  const card = { ref: page, className: styles['form'], 'data-width': form.look?.width };
  const pictures = <>{form.look?.banner && <div className={styles['top']}><Banner look={form.look} /></div>}<Logo look={form.look} /></>;
  const head = <h1>{form.title || t('Form')}</h1>;
  if (isSent) {
    return (
      <div {...card}>
        {pictures}
        <div data-news="" tabIndex={-1} role="status" className={styles['thanks']}>{head}{form.thanks ? <RichText text={form.thanks} /> : <p>{t('Thank you. Your answers have arrived.')}</p>}</div>
        {isTrial && <p className={styles['note']}>{t('This was only a look at the form. Nothing was sent.')}</p>}
        {(form.again || isTrial) && <Button onClick={() => { filling.again(); }}>{t('Fill in another one')}</Button>}
      </div>
    );
  }
  return (
    <div {...card}>
      {pictures}
      <header>{head}{form.intro && <RichText text={form.intro} />}</header>
      <form noValidate onSubmit={(event) => { event.preventDefault(); void filling.send(); }}>
        <fieldset disabled={isBusy}>
          <legend className="unseen">{t('Questions')}</legend>
          {asked.map((question) => {
            const { fieldId } = question;
            return (
              <Question key={fieldId} question={question} answer={answers.get(fieldId)} problem={problems.get(fieldId)} timeZone={form.timeZone} way={way} onWrite={(answer) => { filling.write(fieldId, answer); }}
                files={{ mostBytes: form.files.mostBytes, onAdd: (files) => { filling.addFiles(fieldId, files); }, onTakeOut: (key) => { filling.takeOut(fieldId, key); }, onTryAgain: (key) => { filling.tryAgain(fieldId, key); } }} />
            );
          })}
          {form.questions.length === 0 && <p>{t('This form has no questions yet.')}</p>}
        </fieldset>
        {children}
        {wrong && (
          <div data-news="" tabIndex={-1} role="alert" className={styles['wrong']}><p>{wrong.text}</p>
            {wrong.canSendAnew && <Button onClick={() => { void filling.sendAnew(); }}>{t('Send as a new answer')}</Button>}</div>
        )}
        <p role="status" className={styles['count']}>{problems.size > 1 ? t('{count} questions need another look.', { count: problems.size }) : ''}</p>
        <div><Button look="main" type="submit" busy={isBusy}>{isBusy ? t('Sending…') : form.sendLabel || t('Send')}</Button></div>
      </form>
    </div>
  );
}
