import { useMemo, useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { AuditPage, AuditRow, Id, UserView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { Labelled } from '../parts/TextField.tsx';
import { tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useStore } from '../state/store.ts';
import { AUDIT_TEXTS, didText, whoText } from './auditTexts.ts';
import { flatDetails } from './details.ts';
import { OlderPages } from './olderPages.ts';
import styles from './Audit.module.css';

const when = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'medium' });

type Filter = { userId: string; action: string };

/** What the readAudit route may be asked, built only from parts that are set. */
function queryOf(filter: Filter, before?: number) {
  return {
    ...(filter.userId !== '' ? { userId: filter.userId as Id<'user'> } : {}),
    ...(filter.action !== '' ? { action: filter.action } : {}),
    ...(before !== undefined ? { before } : {}),
  };
}

/** The log of what happened, newest first, with filters for who and what. */
export function Audit() {
  const people = useLoad<UserView[]>('admin-audit-people', async () => (await call('listUsers')).users);
  const [filter, setFilter] = useState<Filter>({ userId: '', action: '' });
  const loaded = useLoad<AuditPage>(`admin-audit-${filter.userId}-${filter.action}`, () => call('readAudit', { query: queryOf(filter) }));
  const pages = useMemo(() => new OlderPages<AuditRow, number>((before) => call('readAudit', { query: queryOf(filter, before) })), [filter]);
  useStore(pages.store);
  if (people.state === 'failed') return <Failed error={people.error} onRetry={people.reload} />;
  const names = people.state === 'ready' ? people.data : null;
  if (!names) return <Loading />;
  const data = loaded.state === 'ready' ? loaded.data : null;
  const change = (patch: Partial<Filter>): void => { setFilter((before) => ({ ...before, ...patch })); };
  const older = pages.below(data);
  const rows = [...(data?.entries ?? []), ...older.entries];
  return (
    <section className={styles['section']} aria-label={t('Audit log')}>
      <header><h2>{t('Audit log')}</h2></header>
      <div className={styles['filters']}>
        <Labelled label={t('Who')}>
          {({ id, 'aria-describedby': describedBy }) => (
            <select id={id} aria-describedby={describedBy} className={styles['select']} value={filter.userId}
              onChange={(event) => { change({ userId: event.target.value }); }}>
              <option value="">{t('Everyone')}</option>
              {names.map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
            </select>
          )}
        </Labelled>
        <Labelled label={t('Action')}>
          {({ id, 'aria-describedby': describedBy }) => (
            <select id={id} aria-describedby={describedBy} className={styles['select']} value={filter.action}
              onChange={(event) => { change({ action: event.target.value }); }}>
              <option value="">{t('Everything')}</option>
              {Object.entries(AUDIT_TEXTS).map(([action, text]) => <option key={action} value={action}>{text}</option>)}
            </select>
          )}
        </Labelled>
      </div>
      {!data && (loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={loaded.reload} /> : <Loading />)}
      {data && rows.length === 0 && <Empty title={t('Nothing logged')} />}
      {data && rows.length > 0 && (
        <>
          <ul className={styles['entries']}>
            {rows.map((row) => (
              <li key={row.seq}>
                <p>
                  <span className={styles['when']}>{when.format(new Date(row.at))}</span>{' '}
                  <Say text="<b>{who}</b> {did}." b={(words) => <strong>{words}</strong>} who={whoText(row, names)} did={didText(row)} />
                </p>
                {row.address && <p className={styles['small']}>{t('Address {address}', { address: row.address })}</p>}
                {flatDetails(row.details).length > 0 && (
                  <details>
                    <summary>{t('Details')}</summary>
                    <dl className={styles['details']}>
                      {flatDetails(row.details).map(([label, value]) => (
                        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                      ))}
                    </dl>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {older.next !== null && <Button busy={older.isBusy} onClick={() => { tell(pages.more(data)); }}>{t('Show older')}</Button>}
        </>
      )}
    </section>
  );
}
