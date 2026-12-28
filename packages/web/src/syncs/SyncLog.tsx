import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, SyncLogEntry, SyncLogPage } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { FormError } from '../parts/FormError.tsx';
import { When } from '../parts/When.tsx';
import { Go } from '../shell/Go.tsx';
import { basePlace } from '../state/place.ts';
import { isAboutRecord, logText } from './logTexts.ts';
import styles from './Syncs.module.css';

/** What the sync has written down, newest first. `tableId`: its table in this base; null: it isn't open to this person. */
export function SyncLog({ baseId, syncId, tableId }: { baseId: Id<'base'>; syncId: Id<'sync'>; tableId: Id<'table'> | null }) {
  const read = (before?: number): Promise<SyncLogPage> => call('readSyncLog', { params: { baseId, syncId }, query: before === undefined ? {} : { before } });
  const first = useLoad(`log-${syncId}`, () => read());
  const [page, setPage] = useState<SyncLogPage | null>(null);
  useEffect(() => { setPage(first.data); }, [first.data]);
  const more = useSubmit(async () => {
    const before = page?.next;
    if (!before) return;
    const next = await read(before);
    setPage((now) => (now?.next === before ? { entries: [...now.entries, ...next.entries], next: next.next } : now));
  });
  if (first.state === 'failed') return <Failed error={first.error} onRetry={first.reload} />;
  if (!page) return <Loading what={t('Loading what happened')} />;
  return (
    <div className={styles['log']}>
      <ol aria-label={t('What happened, newest first')}>
        {page.entries.map((entry) => <li key={entry.seq}><When at={entry.at} /><p>{logText(entry)}{isAboutRecord(entry) && <> <RecordOf entry={entry} place={{ baseId, tableId }} /></>}</p></li>)}
      </ol>
      <FormError>{more.error}</FormError>
      {page.next !== null && <Button busy={more.busy} onClick={more.submit}>{t('Show older ones')}</Button>}
    </div>
  );
}
function RecordOf({ entry: { record }, place: { baseId, tableId } }: { entry: SyncLogEntry; place: { baseId: Id<'base'>; tableId: Id<'table'> | null } }) {
  if (!record || !tableId) return <span>{t('You can\'t see the record, or it is gone.')}</span>;
  const name = record.name === null ? t('A record whose name you can\'t see') : record.name || t('Unnamed record');
  return <Go to={basePlace(baseId, { tableId, recordId: record.id })}>{t('Open: {name}', { name })}</Go>;
}
