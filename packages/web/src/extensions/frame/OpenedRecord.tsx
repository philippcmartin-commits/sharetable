import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import type { BaseDescription, Id, TableDescription } from '@sharetable/shared';
import { useRecordStore } from '../../interfaces/detail/useRecordStore.ts';
import type { GridConfig } from '../../grid/columns.ts';

const RecordPanel = lazy(() => import('../../record/RecordPanel.tsx'));

interface Opened { base: BaseDescription; table: TableDescription; shown: GridConfig['fields']; recordId: Id<'record'>; onOpen: (recordId: Id<'record'>) => void; onClose: () => void; news?: ReactNode }
/** A record that an extension has opened, in the window of the app. The extension doesn't learn what is in there or what happens to it. */
export function OpenedRecord({ base, table, ...opened }: Opened) {
  const store = useRecordStore(base.id, table.id);
  return store && <Suspense><RecordPanel base={base} table={table} data={store.data} changes={store.changes} hasUndo {...opened} /></Suspense>;
}
