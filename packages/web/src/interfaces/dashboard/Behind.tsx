import { useMemo } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { PageView } from '@sharetable/shared';
import { IconButton } from '../../parts/Button.tsx';
import { Empty, Loading } from '../../parts/Loading.tsx';
import { useMedia } from '../../parts/useMedia.ts';
import { useStore } from '../../state/store.ts';
import { UndoButtons } from '../../view/UndoButtons.tsx';
import { useOpenTable } from '../../view/useOpenTable.ts';
import type { OpenTable } from '../../view/useOpenTable.ts';
import { RecordWindow } from '../detail/RecordWindow.tsx';
import { useDetail } from '../detail/useDetail.ts';
import { filterWords } from '../filterWords.ts';
import type { Chart } from './groupFilter.ts';
import { asGroup, hasLost, readOwnFilter } from '../ownFilter.ts';
import type { OwnFilter } from '../ownFilter.ts';
import styles from '../Pages.module.css';
import { PageBoard } from '../records/PageBoard.tsx';
import { mayChange, PLAIN, tableOnPage } from '../records/pageRecords.ts';
import type { PageTable } from '../records/pageRecords.ts';
import { usePageWay } from '../way.ts';
import own from './Behind.module.css';

interface Props { page: PageView; chart: Chart; index: number; isDraft: boolean }
/** The records behind a group of a chart, in place of the dashboard. They come through the door of the chart, so with the fields that it shows. */
export function Behind({ page, chart, index, isDraft }: Props) {
  const { spot, go } = usePageWay();
  const plain = useMemo(() => tableOnPage({ page, isDraft, item: index, name: chart.title || page.name, source: chart.source, looks: PLAIN }), [page, isDraft, index, chart]);
  const filter = useMemo(() => (plain ? readOwnFilter(spot.filter, plain.base, plain.table) : []), [plain, spot.filter]);
  const records = useMemo(() => tableOnPage({ page, isDraft, item: index, name: chart.title || page.name, source: chart.source, looks: PLAIN, own: asGroup(filter) }), [page, isDraft, index, chart, filter]);
  const back = (): void => { go({ item: null, recordId: null, filter: null }); };
  const says = !records ? t('You can\'t see the records of this chart.') : hasLost(spot.filter, filter) ? t('The chart has changed since, so these records can\'t be found any more. Go back and choose again.') : null;
  return records && says === null ? <Records key={records.base.id} page={page} chart={chart} index={index} isDraft={isDraft} records={records} filter={filter} onBack={back} />
    : <><header className={own['head']}><IconButton icon="left" label={t('Back to {name}', { name: page.name })} onClick={back} /></header><Empty title={t('Nothing to see here')}><p>{says}</p></Empty></>;
}
function Records({ page, chart, index, isDraft, records, filter, onBack }: Props & { records: PageTable; filter: OwnFilter; onBack: () => void }) {
  const { spot, go } = usePageWay();
  const { base, table } = records;
  const open = useOpenTable(base, table, records.view, records.config, '');
  const detail = useDetail(page, isDraft, chart.source, spot.recordId);
  const isSmall = useMedia('(max-width: 699px)');
  const words = filter.flatMap((condition) => { const field = table.fields.find(({ id }) => id === condition.fieldId); return field ? [`${field.name}: ${filterWords(condition, field, base)}`] : []; });
  return (
    <>
      <header className={own['head']}>
        <IconButton icon="left" label={t('Back to {name}', { name: page.name })} onClick={onBack} />
        <h2>{chart.title || t('Records')}</h2>
        <p>{words.join(' · ')}{open && !isSmall && <Count open={open} />}</p>
        {open && mayChange(records) && <UndoButtons changes={open.changes} />}
      </header>
      <div className={styles['screen']}>
        <div className={styles['records']}>{open ? <PageBoard records={records} open={open} search="" asCards={isSmall} onOpen={(recordId) => { go({ recordId }); }} /> : <Loading />}</div>
        {open && spot.recordId && <RecordWindow records={records} open={open} detail={detail} isDraft={isDraft} recordId={spot.recordId}
          onOpen={(recordId) => { go({ recordId }); }} onClose={() => { go({ recordId: null }); }} />}
      </div>
    </>
  );
}
function Count({ open }: { open: OpenTable }) {
  const { head } = useStore(open.data.state);
  return head && <span role="status">{tCount(head.count, '{count} record', '{count} records')}</span>;
}
