import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { AccessNews, AutomationAlert, AutomationMessage, InboxPage, InboxRecord as Item, InboxWarning as Warning, MarkReadInput, RecordLevel, SyncNews } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { behindPage } from '../api/door.ts';
import { Button, IconButton } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { showPart } from '../record/shownPart.ts';
import { inbox, marked, setUnread } from '../state/inbox.ts';
import { basePlace, goTo, interfacePlace } from '../state/place.ts';
import { useStore } from '../state/store.ts';
import { InboxAccess } from './InboxAccess.tsx';
import { InboxMessage, withMessageRead } from './InboxMessage.tsx';
import { InboxAlert } from './InboxAlert.tsx';
import { InboxRecord } from './InboxRecord.tsx';
import { InboxSync } from './InboxSync.tsx';
import { InboxWarning } from './InboxWarning.tsx';
import { placeOf, withAccessRead } from './accessNews.ts';
import { aroundRecords, withAlertRead } from './alerts.ts';
import { isOfRecord, joined, withRead } from './texts.ts';
import { withNewsRead } from './syncNews.ts';
import { withWarningRead } from './warnings.ts';
import styles from './Inbox.module.css';

/** What this person was told, by record and with what is unread first. The server leaves out what they can't see any more. */
export default function Inbox({ mayRead, onClose }: { mayRead: boolean; onClose: () => void }) {
  const { unread, news } = useStore(inbox);
  const loaded = useLoad('inbox', () => call('listInbox', { query: {} }));
  const [page, setPage] = useState<InboxPage | null>(null);
  useEffect(() => { if (loaded.data) { setPage(loaded.data); setUnread(loaded.data.unread); } }, [loaded.data]);
  const { reload } = loaded;
  const shown = useRef(news);
  useEffect(() => { if (shown.current !== news) { shown.current = news; reload(); } }, [news, reload]);

  if (!page) return loaded.state === 'failed' ? <Failed error={loaded.error} onRetry={reload} /> : <Loading what={t('Loading notifications')} />;
  const change = (next: Partial<InboxPage>): void => { setPage((now) => now && { ...now, ...next }); };
  const mark = (body: MarkReadInput): void => { tell(marked(call('markRead', { body })).catch((error: unknown) => { reload(); throw error; })); };
  const readAll = (): void => {
    change({
      records: withRead(page.records, null), alerts: withAlertRead(page.alerts, null), warnings: withWarningRead(page.warnings, null), syncs: withNewsRead(page.syncs, null),
      messages: withMessageRead(page.messages, null), access: withAccessRead(page.access, null),
    });
    mark({ all: true, upTo: page.upTo, alerts: page.alerts.map(({ runId }) => runId), warnings: page.warnings.map(({ id }) => id), syncs: page.syncs.map(({ id }) => id),
      messages: page.messages.map(({ id }) => id), access: page.access.map(({ id }) => id) });
  };
  const read = (which: Item): void => {
    const { upTo } = page;
    if (!mayRead || !upTo || which.unread === 0) return;
    change({ records: withRead(page.records, which) });
    mark({ recordId: which.recordId, upTo });
  };
  const readAlert = (alert: AutomationAlert): void => {
    if (!mayRead || !alert.unread) return;
    change({ alerts: withAlertRead(page.alerts, alert) });
    mark({ alerts: [alert.runId] });
  };
  const openAlert = (alert: AutomationAlert): void => {
    const { baseId, automationId, runId } = alert;
    readAlert(alert);
    onClose();
    goTo(basePlace(baseId, { part: 'automations', automationId, runs: runId }));
  };
  const readWarning = ({ id, unread: isUnread }: Warning): void => {
    if (!mayRead || !isUnread) return;
    change({ warnings: withWarningRead(page.warnings, id) });
    mark({ warnings: [id] });
  };
  const readNews = ({ id, unread: isUnread }: SyncNews): void => {
    if (!mayRead || !isUnread) return;
    change({ syncs: withNewsRead(page.syncs, id) });
    mark({ syncs: [id] });
  };
  const readMessage = ({ id, unread: isUnread }: AutomationMessage): void => {
    if (!mayRead || !isUnread) return;
    change({ messages: withMessageRead(page.messages, id) });
    mark({ messages: [id] });
  };
  const openMessage = (message: AutomationMessage): void => {
    const { baseId, record } = message;
    readMessage(message);
    onClose();
    goTo(record?.page ? interfacePlace(baseId, { ...record.page, recordId: record.recordId }) : basePlace(baseId, record ? { tableId: record.tableId, recordId: record.recordId } : {}));
  };
  const readAccess = ({ id, unread: isUnread }: AccessNews): void => {
    if (!mayRead || !isUnread) return;
    change({ access: withAccessRead(page.access, id) });
    mark({ access: [id] });
  };
  const openNews = (one: SyncNews): void => {
    const { kind, baseId, tableId } = one;
    readNews(one);
    onClose();
    goTo(basePlace(baseId, { tableId, ...(kind === 'paused' ? { part: 'syncs' } : {}) }));
  };
  const open = (record: Item): void => {
    read(record);
    showPart(record.entries.some(({ comment }) => comment) ? 'comments' : 'fields');
    onClose();
    const { baseId, tableId, recordId, page: onPage } = record;
    goTo(onPage ? interfacePlace(baseId, { ...onPage, recordId }) : basePlace(baseId, { tableId, recordId }));
  };
  const mute = (record: Item): void => {
    const { baseId, tableId, recordId, page: onPage } = record;
    const params = { baseId: onPage ? behindPage({ baseId, ...onPage, isDraft: false }) : baseId, tableId, recordId };
    const set = async (level: RecordLevel | null): Promise<void> => {
      await call('setRecordNotifications', { params, body: { level } });
      const muted = level === 'off';
      setPage((now) => now && { ...now, records: now.records.map((one) => (isOfRecord(one, record) ? { ...one, muted } : one)) });
    };
    const begin = async (): Promise<void> => {
      if (record.muted) { await set(null); return; }
      // What it was before, for example every comment, comes back with "Undo".
      const { level } = await call('readRecordNotifications', { params });
      await set('off');
      say(t('You won\'t hear of this record any more.'), { action: { label: t('Undo'), run: () => { tell(set(level)); } } });
    };
    tell(begin());
  };
  const more = async (before: string): Promise<void> => {
    const next = await call('listInbox', { query: { before } });
    // It can be a list that is gone: a second click, or the list was loaded anew meanwhile.
    setPage((now) => (now?.next === before ? { ...now, records: joined(now.records, next.records), next: next.next } : now));
  };
  const { next } = page;
  const { above, below } = aroundRecords(page.alerts, loaded.data?.alerts ?? page.alerts);
  const alertRow = (alert: AutomationAlert) => <InboxAlert key={alert.automationId} alert={alert} onOpen={() => { openAlert(alert); }} onRead={mayRead ? () => { readAlert(alert); } : null} />;
  const messageRow = (message: AutomationMessage) => <InboxMessage key={message.id} message={message} onOpen={() => { openMessage(message); }} onRead={mayRead ? () => { readMessage(message); } : null} />;
  return (
    <div className={styles['inbox']}>
      <header>
        <h2>{t('Notifications')}</h2>
        <span>
          {mayRead && unread > 0 && <Button look="quiet" icon="check" onClick={readAll}>{t('Mark all as read')}</Button>}
          <IconButton icon="gear" label={t('What you are told about')} onClick={() => { onClose(); goTo({ page: 'account' }); }} />
        </span>
      </header>
      {page.records.length + page.alerts.length + page.warnings.length + page.syncs.length + page.messages.length + page.access.length === 0 ? <Empty title={t('Nothing new')}>
        <p>{t('You hear of mentions, replies to you, records and rights that are given to you, and automations that fail.')}</p></Empty> : (
        <ul>
          {page.warnings.map((warning) => (
            <InboxWarning key={warning.id} warning={warning} onOpen={() => { readWarning(warning); onClose(); goTo({ page: 'admin', section: 'backups' }); }} onRead={mayRead ? () => { readWarning(warning); } : null} />
          ))}
          {page.access.map((one) => <InboxAccess key={one.id} news={one} onOpen={() => { readAccess(one); onClose(); goTo(placeOf(one)); }} onRead={mayRead ? () => { readAccess(one); } : null} />)}
          {page.syncs.map((one) => <InboxSync key={one.id} news={one} onOpen={() => { openNews(one); }} onRead={mayRead ? () => { readNews(one); } : null} />)}
          {page.messages.filter(({ unread: isUnread }) => isUnread).map(messageRow)}
          {above.map(alertRow)}
          {page.records.map((record) => (
            <InboxRecord key={`${record.tableId}${record.recordId}`} record={record} onOpen={() => { open(record); }}
              onRead={mayRead ? () => { read(record); } : null} onMute={mayRead ? () => { mute(record); } : null} />
          ))}
          {page.messages.filter(({ unread: isUnread }) => !isUnread).map(messageRow)}
          {below.map(alertRow)}
        </ul>
      )}
      {next && <p className={styles['more']}><Button onClick={() => { tell(more(next)); }}>{t('Show more')}</Button></p>}
    </div>
  );
}
