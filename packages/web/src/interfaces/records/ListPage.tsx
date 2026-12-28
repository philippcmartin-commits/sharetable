import { useMemo, useState } from 'react';
import { t } from '@sharetable/shared';
import type { PageConfig, PageView } from '@sharetable/shared';
import { useRemembered } from '../../boards/useRemembered.ts';
import { IconButton } from '../../parts/Button.tsx';
import { Empty, Loading } from '../../parts/Loading.tsx';
import { useMedia } from '../../parts/useMedia.ts';
import { useStore } from '../../state/store.ts';
import { NewRecordButton } from '../../view/NewRecordButton.tsx';
import { SearchBox } from '../../view/SearchBox.tsx';
import { UndoButtons } from '../../view/UndoButtons.tsx';
import { useOpenTable } from '../../view/useOpenTable.ts';
import type { OpenTable } from '../../view/useOpenTable.ts';
import { RecordWindow } from '../detail/RecordWindow.tsx';
import { useDetail } from '../detail/useDetail.ts';
import { asGroup, ownFilterText, readOwnFilter } from '../ownFilter.ts';
import { PageHead } from '../PageHead.tsx';
import styles from '../Pages.module.css';
import { usePageWay } from '../way.ts';
import { OwnFilters } from './OwnFilters.tsx';
import { PageBoard } from './PageBoard.tsx';
import { mayChange, tableOnPage } from './pageRecords.ts';
import type { PageTable } from './pageRecords.ts';

type Config = Extract<PageConfig, { type: 'list' }>;
interface Props { page: PageView; config: Config; isDraft: boolean }

/** Records with the filters and the search that the page offers. */
export function ListPage({ page, config, isDraft }: Props) {
  const { spot } = usePageWay();
  const plain = useMemo(() => tableOnPage({ page, isDraft, item: null, name: page.name, source: config.source, looks: config }), [page, isDraft, config]);
  // One for each field, because that is what the buttons show.
  const own = useMemo(() => (plain ? readOwnFilter(spot.filter, plain.base, plain.table)
    .filter(({ fieldId }, at, all) => config.userFilters.includes(fieldId) && all.findIndex((one) => one.fieldId === fieldId) === at) : []), [plain, spot.filter, config]);
  const records = useMemo(() => tableOnPage({ page, isDraft, item: null, name: page.name, source: config.source, looks: config, buttons: config.buttons, own: asGroup(own) }), [page, isDraft, config, own]);
  if (!records) return <><PageHead name={page.name} description={config.description} /><Empty title={t('Nothing to see here')}><p>{t('This page has no records that you can see.')}</p></Empty></>;
  // Another layout begins anew. Everything else is taken over while the page is open.
  return <Records key={`${records.base.id} ${config.layout.as}`} page={page} config={config} isDraft={isDraft} records={records} own={own} />;
}
function Records({ page, config, isDraft, records, own }: Props & { records: PageTable; own: ReturnType<typeof readOwnFilter> }) {
  const { spot, go } = usePageWay();
  const [search, setSearch] = useState('');
  const { base, table, view } = records;
  const open = useOpenTable(base, table, view, records.config, config.search ? search : '');
  const detail = useDetail(page, isDraft, config.source, spot.recordId);
  const isSmall = useMedia('(max-width: 699px)');
  const [small, setSmall] = useRemembered(view.id, 'small', ['cards', 'columns']);
  const show = (recordId: typeof spot.recordId): void => { go({ recordId }); };
  return (
    <>
      <PageHead name={page.name} description={config.description}>
        <OwnFilters base={base} table={table} fieldIds={config.userFilters} filter={own} onChange={(next, isMore) => { go({ filter: ownFilterText(next) }, { replace: isMore }); }} />
        <span className={styles['space']} />
        {open && <Saving open={open} />}
        {isSmall && config.layout.as === 'grid' && (
          <IconButton icon={small === 'cards' ? 'grid' : 'gallery'} label={small === 'cards' ? t('Show as columns') : t('Show as cards')} onClick={() => { setSmall(small === 'cards' ? 'columns' : 'cards'); }} />
        )}
        {open && <NewRecordButton data={open.data} />}
        {open && mayChange(records) && <UndoButtons changes={open.changes} />}
        {config.search && <SearchBox label={t('Search on this page')} search={search} onSearch={setSearch} />}
      </PageHead>
      <div className={styles['screen']}>
        <div className={styles['records']}>{open ? <PageBoard records={records} open={open} search={config.search ? search : ''} asCards={isSmall && small === 'cards'} onOpen={show} /> : <Loading />}</div>
        {open && spot.recordId && <RecordWindow records={records} open={open} detail={detail} isDraft={isDraft} recordId={spot.recordId} onOpen={show} onClose={() => { show(null); }} />}
      </div>
    </>
  );
}
function Saving({ open }: { open: OpenTable }) {
  const { busy } = useStore(open.changes.state);
  return <span role="status" className={styles['state']}>{busy > 0 ? t('Saving…') : ''}</span>;
}
