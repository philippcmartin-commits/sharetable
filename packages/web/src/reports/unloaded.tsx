import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { VIEW_BY_LINK, t } from '@sharetable/shared';
import type { SessionInfo } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import styles from '../parts/Loading.module.css';
import { askWindows, mailFor, written } from './written.ts';

/**
 * The app itself could not be loaded, so nobody is known yet, and nothing of the app may be needed here except what the first file brings: it may be the part that is
 * missing. Whoever isn't signed in, or has only an interface, a form or a link, keeps the plain sentence that stands there already.
 */
export default function offerReport(place: HTMLElement, error: unknown): void {
  if (location.pathname !== '/f' && location.pathname !== VIEW_BY_LINK) offer(place, error).catch(() => {});
}
async function offer(place: HTMLElement, error: unknown): Promise<void> {
  const answer = await fetch('/api/v1/session');
  if (!answer.ok) return;
  const { installed } = await answer.json() as SessionInfo;
  if (!installed?.reportsTo) return;
  const text = written({ error, version: installed.version, where: 'before the first screen', now: new Date(), windows: await askWindows() }); // no text
  createRoot(place).render(<Unloaded text={text} to={installed.reportsTo} />);
}

function Unloaded({ text, to }: { text: string; to: string }) {
  const shown = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState('');
  const mail = mailFor(to, text);
  /** Without https there is no clipboard for a page. The text is chosen then, and the keyboard copies it. */
  const copy = (): void => {
    shown.current?.select();
    (navigator.clipboard as Clipboard | undefined)?.writeText(text).then(() => { setMessage(t('The report is copied.')); }, () => {});
  };
  return (
    <main className={styles['failed']}>
      <p role="alert">{t('This page could not be loaded. Load it again.')}</p>
      <details>
        <summary>{t('Send an error report')}</summary>
        <div className={styles['failed']} style={{ padding: '0.75rem 0' }}>
          <p>{t('The report goes to the people who make ShareTable. You send it with your own mail, so they see your email address. ShareTable itself sends nothing.')}</p>
          <textarea ref={shown} aria-label={t('The whole report')} lang="en" readOnly rows={16} style={{ width: 'min(28rem, 100vw - 5rem)' }} value={text} />
          <p>{t('Names, contents of tables, addresses and passwords are left out. Read it all the same before you send it.')}</p>
          <Button onClick={copy}>{t('Copy the report')}</Button>
          <p role="status">{message}</p>
          <p><a href={mail.href} onClick={() => { if (!mail.isWhole) copy(); }}>{t('Open my mail program')}</a></p>
          <p>{t('If no mail program opens, copy the report and send it to {address}.', { address: to })}</p>
          <p>{t('Not for security holes: the file SECURITY.md of the project says where those go.')}</p>
        </div>
      </details>
    </main>
  );
}
