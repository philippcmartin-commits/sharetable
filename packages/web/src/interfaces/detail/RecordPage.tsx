import { lazy, Suspense, useMemo, useState } from 'react';
import { t } from '@toastable/shared';
import type { PageConfig, PageView } from '@toastable/shared';
import { Empty, Loading } from '../../parts/Loading.tsx';
import { SearchBox } from '../../view/SearchBox.tsx';
import { useOpenTable } from '../../view/useOpenTable.ts';
import { PageHead } from '../PageHead.tsx';
import { PageBoard } from '../records/PageBoard.tsx';
import { PLAIN, tableOnPage } from '../records/pageRecords.ts';
import type { PageTable } from '../records/pageRecords.ts';
import { usePageWay } from '../way.ts';
import styles from '../Pages.module.css';
import { useRecordStore } from './useRecordStore.ts';

const RecordPanel = lazy(() => import('../../record/RecordPanel.tsx'));

/** A page for one record. Whoever comes without one chooses it first. */
export function RecordPage({ page, config, isDraft }: { page: PageView; config: Extract<PageConfig, { type: 'record' }>; isDraft: boolean }) {
  const { spot, go } = usePageWay();
  const records = useMemo(() => tableOnPage({ page, isDraft, item: null, name: page.name, source: config.source, looks: PLAIN, buttons: config.buttons }), [page, isDraft, config]);
  if (!records) return <><PageHead name={page.name} description={config.description} /><Empty title={t('Nothing to see here')}><p>{t('This page has no records that you can see.')}</p></Empty></>;
  if (!spot.recordId) return <Choosing page={page} description={config.description} records={records} />;
  return (
    <>
      <PageHead name={page.name} description={config.description} />
      <div className={styles['screen']} data-page=""><One key={records.base.id} records={records} recordId={spot.recordId} onOpen={(recordId) => { go({ recordId }); }} onClose={() => { go({ recordId: null }); }} /></div>
    </>
  );
}
function One({ records: { base, table, config, rows }, ...opened }: { records: PageTable } & Pick<Parameters<typeof RecordPanel>[0], 'recordId' | 'onOpen' | 'onClose'>) {
  const store = useRecordStore(base.id, table.id);
  return store && <Suspense fallback={<Loading />}><RecordPanel base={base} table={table} shown={config.fields} rows={rows} data={store.data} changes={store.changes} hasUndo isWhole {...opened} /></Suspense>;
}
function Choosing({ page, description, records }: { page: PageView; description: string; records: PageTable }) {
  const { go } = usePageWay();
  const [search, setSearch] = useState('');
  const { base, table, view, config } = records;
  const open = useOpenTable(base, table, view, config, search);
  return (
    <>
      <PageHead name={page.name} description={description}><span className={styles['space']} /><SearchBox label={t('Search on this page')} search={search} onSearch={setSearch} /></PageHead>
      <div className={styles['screen']}><div className={styles['records']}>
        {open ? <PageBoard records={records} open={open} search={search} asCards onOpen={(recordId) => { go({ recordId }); }} /> : <Loading />}
      </div></div>
    </>
  );
}
