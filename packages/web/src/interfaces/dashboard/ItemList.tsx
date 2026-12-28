import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@sharetable/shared';
import type { DashboardItem, PageView } from '@sharetable/shared';
import { Loading } from '../../parts/Loading.tsx';
import { useMedia } from '../../parts/useMedia.ts';
import { useOpenTable } from '../../view/useOpenTable.ts';
import { RecordWindow } from '../detail/RecordWindow.tsx';
import { useDetail } from '../detail/useDetail.ts';
import { PageBoard } from '../records/PageBoard.tsx';
import { tableOnPage } from '../records/pageRecords.ts';
import type { PageTable } from '../records/pageRecords.ts';
import { usePageWay } from '../way.ts';
import styles from './ItemView.module.css';

type List = Extract<DashboardItem, { kind: 'list' }>;
interface Props { page: PageView; item: List; index: number; isDraft: boolean; host: HTMLElement | null }
/** A list on a dashboard. It has a door of its own, so another list of the same table can show and allow something else. */
export function ItemList({ page, item, index, isDraft, host }: Props) {
  const records = useMemo(() => tableOnPage({ page, isDraft, item: index, name: item.title || page.name, source: item.source, looks: item }), [page, isDraft, index, item]);
  if (!records) return <p className={styles['problem']}>{t('There is nothing here that you can see.')}</p>;
  return <Records key={`${records.base.id} ${item.source.tableId} ${item.layout.as}`} page={page} item={item} index={index} isDraft={isDraft} host={host} records={records} />;
}
function Records({ page, item, index, isDraft, host, records }: Props & { records: PageTable }) {
  const { spot, go } = usePageWay();
  const open = useOpenTable(records.base, records.table, records.view, records.config, '');
  const isMine = spot.item === index && spot.recordId !== null;
  const detail = useDetail(page, isDraft, item.source, spot.recordId, isMine);
  const isSmall = useMedia('(max-width: 699px)');
  if (!open) return <Loading />;
  return (
    <>
      <PageBoard records={records} open={open} search="" asCards={isSmall} onOpen={(recordId) => { go({ item: index, recordId }); }} />
      {host && isMine && spot.recordId && createPortal(
        <RecordWindow records={records} open={open} detail={detail} isDraft={isDraft} hasUndo recordId={spot.recordId}
          onOpen={(recordId) => { go({ item: index, recordId }); }} onClose={() => { go({ item: null, recordId: null }); }} />, host)}
    </>
  );
}
