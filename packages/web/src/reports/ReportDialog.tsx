import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { Dialog } from '../parts/Dialog.tsx';
import { Labelled } from '../parts/TextField.tsx';
import type { Reported } from './ReportButton.tsx';
import { askWindows, mailFor, written } from './written.ts';
import styles from './ReportDialog.module.css';

/** All of the report, before anything happens with it. The person's own mail program sends it, or nobody does. */
export default function ReportDialog({ error, where, version, to, onClose }: Reported) {
  const [doing, setDoing] = useState('');
  const [windows, setWindows] = useState('');
  const [message, setMessage] = useState('');
  const [now] = useState(() => new Date());
  const shown = useRef<HTMLPreElement>(null);
  useEffect(() => { void askWindows().then(setWindows); }, []);
  const text = written({ error, where, version, now, doing, windows });
  const mail = mailFor(to, text);
  const copy = (done: string): void => { void copyText(text, shown.current).then((isDone) => { setMessage(isDone ? done : COPY_BY_HAND); }); };
  return (
    <Dialog title={error === null ? t('Report a problem') : t('Send an error report')} size="l" holdsPage={false} onClose={onClose}
      actions={<>
        <Button onClick={() => { copy(t('The report is copied.')); }}>{t('Copy the report')}</Button>
        <a href={mail.href} className={styles['mail']} onClick={() => { if (!mail.isWhole) copy(t('The report is copied. Paste it into the mail.')); }}>{t('Open my mail program')}</a>
      </>}>
      <p>{t('The report goes to the people who make ShareTable. You send it with your own mail, so they see your email address. ShareTable itself sends nothing.')}</p>
      <Labelled label={error === null ? t('What is wrong?') : t('What were you doing? (optional)')} hint={t('This becomes a part of the report, just as you write it.')}>
        {(ids) => <textarea {...ids} className={styles['doing']} rows={3} maxLength={5000} value={doing} onChange={({ target }) => { setDoing(target.value); }} />}
      </Labelled>
      <section aria-label={t('The whole report')} className={styles['report']}>
        <h3>{t('The whole report')}</h3>
        <pre ref={shown} tabIndex={0} lang="en">{text}</pre>
        <p>{t('Names, contents of tables, addresses and passwords are left out. Read it all the same before you send it.')}</p>
      </section>
      <p>{t('If no mail program opens, copy the report and send it to {address}.', { address: to })}</p>
      <p>{t('Not for security holes: the file SECURITY.md of the project says where those go.')}</p>
      <p role="status">{message}</p>
    </Dialog>
  );
}
