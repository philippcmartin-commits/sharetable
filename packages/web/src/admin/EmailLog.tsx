import { useMemo } from 'react';
import { locale, t } from '@sharetable/shared';
import type { Id, MailLogEntry, MailLogPage } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useStore } from '../state/store.ts';
import { mailProblemText } from './EmailProblems.ts';
import { OlderPages } from './olderPages.ts';
import styles from './EmailLog.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const KINDS: Record<MailLogEntry['kind'], string> = {
  test: t('Test'), atOnce: t('At once'), daily: t('Daily'),
  invite: t('Invite'), newPassword: t('New password'), forgotten: t('Forgotten password'), passwordChanged: t('Password changed'), step: t('Automation'),
};

function stateText(entry: MailLogEntry): string {
  switch (entry.state) {
    case 'waiting': return t('Waiting');
    case 'sent': return t('Sent|an email');
    case 'failed': return entry.problem === null ? t('Failed') : t('Failed: {why}', { why: mailProblemText(entry.problem, entry.code) });
    case 'skipped': return t('Skipped: There was nothing left to tell');
    case 'unknown': return t('Unknown: {why}', { why: mailProblemText('unconfirmed', entry.code) });
  }
}

/** Deliveries without contents, newest first. */
export function EmailLog() {
  const loaded = useLoad<MailLogPage>('admin-mail-log', () => call('listMailLog', { query: {} }));
  const pages = useMemo(() => new OlderPages<MailLogEntry, Id<'mail'>>((before) => call('listMailLog', { query: { before } })), []);
  useStore(pages.store);
  const data = loaded.state === 'ready' ? loaded.data : null;
  const older = pages.below(data);
  const rows = [...(data?.entries ?? []), ...older.entries];
  return (
    <section className={styles['block']} aria-label={t('Mail deliveries')}>
      <header className={styles['head']}>
        <h3>{t('Deliveries')}</h3>
        <Button look="quiet" onClick={loaded.reload}>{t('Reload')}</Button>
      </header>
      <p className={styles['note']}>{t('The log has no text of any mail, only when, to whom and how it went.')}</p>
      {!data && (loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading what={t('Loading deliveries')} />)}
      {data && rows.length === 0 && <Empty title={t('No deliveries yet')} />}
      {data && rows.length > 0 && (
        <>
          <div className={styles['wrap']}>
            <table className={styles['table']} aria-label={t('Mail deliveries')}>
              <thead>
                <tr>
                  <th scope="col">{t('When')}</th>
                  <th scope="col">{t('To|of an email')}</th>
                  <th scope="col">{t('Kind')}</th>
                  <th scope="col">{t('State|of an email')}</th>
                  <th scope="col">{t('Next try')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <tr key={entry.id}>
                    <td><time dateTime={entry.at}>{WHEN.format(new Date(entry.at))}</time></td>
                    <td>{entry.to?.name ?? (entry.kind === 'step' ? t('Address in an automation of {name}', { name: entry.by?.name ?? '–' }) : t('Somebody without an account'))}</td>
                    <td>{KINDS[entry.kind]}</td>
                    <td>{stateText(entry)}</td>
                    <td>{entry.nextTryAt === null ? '—' : <time dateTime={entry.nextTryAt}>{WHEN.format(new Date(entry.nextTryAt))}</time>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {older.next !== null && <Button busy={older.isBusy} onClick={() => { tell(pages.more(data)); }}>{t('Show more')}</Button>}
        </>
      )}
    </section>
  );
}
