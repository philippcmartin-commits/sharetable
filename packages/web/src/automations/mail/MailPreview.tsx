import { t } from '@sharetable/shared';
import type { StepMail } from '@sharetable/shared';
import { RichBlocks } from '../../parts/RichText.tsx';
import { mailStateText, receiverText } from './mailOutput.ts';
import type { MailOutput } from './mailOutput.ts';
import styles from './Mail.module.css';

/** The email as it goes out, drawn from the same parts that the server makes its text and its HTML of. */
export function MailPreview({ mail }: { mail: MailOutput }) {
  const rows = [
    { name: t('To|of an email'), text: mail.to.map(receiverText).join(', ') }, { name: t('Copy to'), text: mail.cc.map(receiverText).join(', ') },
    { name: t('Answers go to'), text: mail.replyTo ? receiverText(mail.replyTo) : '' }, { name: t('Subject'), text: mail.subject },
  ].filter(({ text }) => text !== '');
  return (
    <section className={styles['mail']} aria-label={t('The email')}>
      <dl>{rows.map(({ name, text }) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
      <div className={styles['body']}><RichBlocks blocks={mail.body} /></div>
    </section>
  );
}
/** What became of it, for each who gets it. */
export const Receivers = ({ mails }: { mails: readonly StepMail[] }) => (
  <section className={styles['receivers']} aria-label={t('Who got it')}>
    <h4>{t('Who got it')}</h4>
    <ul>
      {mails.map((mail, index) => (
        <li key={index} data-state={mail.state}><span>{receiverText(mail)}{mail.isCopy && ` ${t('(copy)')}`}{mail.toMe && ` ${t('(for a look, to their own address)')}`}</span><span>{mailStateText(mail)}</span></li>
      ))}
    </ul>
  </section>
);
