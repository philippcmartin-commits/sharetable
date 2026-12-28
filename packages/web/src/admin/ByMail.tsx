import { locale, t } from '@sharetable/shared';
import type { LinkMailState } from '@sharetable/shared';
import { mailProblemText } from './EmailProblems.ts';
import styles from './Users.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });

/** The choice when a link is made. Only where links can be mailed. */
export const ByMail = ({ on, onChange, hint }: { on: boolean; onChange: (on: boolean) => void; hint: string }) => (
  <div className={styles['byMail']}>
    <label><input type="checkbox" checked={on} onChange={(event) => { onChange(event.target.checked); }} />{t('Send it by email')}</label>
    <p className={styles['small']}>{hint}</p>
  </div>
);
/** Whether the mail with an invite went out. */
export function mailedText({ state, at, problem, code }: LinkMailState): string {
  const when = WHEN.format(new Date(at));
  const why = problem === null ? null : problem === 'recipientRefused' ? t('The mail server refused this address. Check how it is written.') : mailProblemText(problem, code);
  switch (state) {
    case 'waiting': return why === null ? t('The email is being sent') : t('The email could not be sent yet and is tried again: {why}', { why });
    case 'sent': return t('Sent by email {when}', { when });
    case 'failed': return why === null ? t('The email could not be sent') : t('The email could not be sent: {why}', { why });
    case 'skipped': return t('The email was not sent');
    case 'unknown': return t('The email may have arrived: the mail server never said that it took it');
  }
}
