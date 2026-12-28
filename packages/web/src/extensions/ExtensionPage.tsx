import { useMemo } from 'react';
import type { Id, PageConfig, PageView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isByLink } from '../api/linkDoor.ts';
import { useDetail } from '../interfaces/detail/useDetail.ts';
import { PageHead } from '../interfaces/PageHead.tsx';
import { PageNews } from '../interfaces/PageNews.tsx';
import { PLAIN, tableOnPage } from '../interfaces/records/pageRecords.ts';
import { usePageWay } from '../interfaces/way.ts';
import { heldOnPage } from './frame/held.ts';
import { OpenedRecord } from './frame/OpenedRecord.tsx';
import { Pane } from './frame/Pane.tsx';

type Config = Extract<PageConfig, { type: 'extension' }>;
interface Props { page: PageView; config: Config; isDraft: boolean }
/** A page of an interface that an extension draws. */
export default function ExtensionPage({ page, config, isDraft }: Props) {
  const { spot, go } = usePageWay();
  const held = useMemo(() => heldOnPage(page, config, isDraft), [page, config, isDraft]);
  const { baseId, interfaceId, id: pageId } = page;
  return (
    <Pane place={pageId} extensionId={config.extensionId} version={page.extension?.version ?? null} builds={isDraft} takesNew={isDraft} held={held} settings={config.settings} timeZone={page.timeZone}
      load={() => call('readPageCode', { params: { baseId, interfaceId, pageId }, query: isDraft ? { draft: '1' } : {} })}
      onOpen={(table, recordId) => { if (isByLink(baseId)) return; const item = config.sources.findIndex(({ key }) => key === table); if (item >= 0) go({ item, recordId }); }}
      head={(tools) => <PageHead name={page.name} description={config.description}>{tools}</PageHead>}
      beside={spot.recordId && spot.item !== null && <Opened key={spot.item} page={page} config={config} isDraft={isDraft} item={spot.item} recordId={spot.recordId} />} />
  );
}
/** As on a list: with the page for records that somebody chose, or with the fields that the extension has. */
function Opened({ page, config, isDraft, item, recordId }: Props & { item: number; recordId: Id<'record'> }) {
  const { go } = usePageWay();
  const source = config.sources[item]?.source ?? NOWHERE;
  const detail = useDetail(page, isDraft, source, recordId);
  const own = detail.page?.config.type === 'record' ? detail.page : null;
  const records = useMemo(() => {
    if (own?.config.type === 'record') return tableOnPage({ page: own, isDraft, item: null, name: own.name, source: own.config.source, looks: PLAIN, buttons: own.config.buttons });
    return config.sources[item] ? tableOnPage({ page, isDraft, item, name: page.name, source, looks: PLAIN }) : null;
  }, [own, page, isDraft, item, source, config]);
  // Not the fields of the extension for a moment first: somebody could begin to write in them.
  if (!records || (detail.isNamed && !detail.page && !detail.isGone && detail.error === null)) return null;
  return (
    <OpenedRecord key={records.base.id} base={records.base} table={records.table} shown={records.config.fields} recordId={recordId} news={own && <PageNews of={detail} />}
      onOpen={(next) => { go({ item, recordId: next }); }} onClose={() => { go({ item: null, recordId: null }); }} />
  );
}
const NOWHERE: Config['sources'][number]['source'] = { tableId: 'tbl' as Id<'table'>, filter: null, sort: [], fields: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null };
