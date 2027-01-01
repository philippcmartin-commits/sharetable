import { lazy, Suspense, useMemo } from 'react';
import type { ReactNode } from 'react';
import type { Id } from '@toastable/shared';
import type { OpenTable } from '../../view/useOpenTable.ts';
import { PageNews } from '../PageNews.tsx';
import { PLAIN, tableOnPage } from '../records/pageRecords.ts';
import type { PageTable } from '../records/pageRecords.ts';
import type { Detail } from './useDetail.ts';
import { useRecordStore } from './useRecordStore.ts';

const RecordPanel = lazy(() => import('../../record/RecordPanel.tsx'));

interface Opened { recordId: Id<'record'>; onOpen: (recordId: Id<'record'>) => void; onClose: () => void }
/** A record of a list beside or over it, the same window as in a base. */
export function RecordWindow({ records, open, detail, isDraft, hasUndo = false, ...opened }: Opened & { records: PageTable; open: OpenTable; detail: Detail; isDraft: boolean; /** The list has no buttons for that. */ hasUndo?: boolean }) {
  const { page, isNamed, isGone, error } = detail;
  const own = useMemo(() => (page?.config.type === 'record' ? tableOnPage({ page, isDraft, item: null, name: page.name, source: page.config.source, looks: PLAIN, buttons: page.config.buttons }) : null), [page, isDraft]);
  // Not the list for a moment first: it can show other fields, and somebody could begin to write in them.
  if (isNamed && !page && !isGone && error === null) return null;
  return (
    <Suspense>
      {own ? <OnItsPage key={own.base.id} records={own} list={open} news={<PageNews of={detail} />} {...opened} />
        : <RecordPanel base={records.base} table={records.table} shown={open.config.fields} rows={records.rows} data={open.data} changes={open.changes} hasUndo={hasUndo} {...opened} />}
    </Suspense>
  );
}
/** With the fields and rights of its own page, which can be others than those of the list. */
function OnItsPage({ records: { base, table, config, rows }, list, ...opened }: Opened & { records: PageTable; list: OpenTable; news: ReactNode }) {
  const store = useRecordStore(base.id, table.id);
  return store && <RecordPanel base={base} table={table} shown={config.fields} rows={rows} data={store.data} changes={store.changes} list={list.data} hasUndo {...opened} />;
}
