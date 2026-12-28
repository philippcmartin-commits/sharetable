import { useMemo, useState } from 'react';
import type { Id } from '@sharetable/shared';
import { changedFields, columnsOf, movedFields } from '../../grid/columns.ts';
import type { GridConfig } from '../../grid/columns.ts';
import { Grid } from '../../grid/Grid.tsx';
import { WIDEST } from '../../grid/sizes.ts';
import type { OpenTable } from '../../view/useOpenTable.ts';
import type { PageTable } from './pageRecords.ts';

interface PageGridProps extends Pick<PageTable, 'base' | 'table'> { open: OpenTable; config: GridConfig; isSearched: boolean; onOpen: (recordId: Id<'record'>) => void }
/** The grid of the app. Width and order of columns can be changed for this visit, and nothing else of it. */
export function PageGrid({ base, table, open: { data, changes, draft }, config, isSearched, onOpen }: PageGridProps) {
  const [width, setWidth] = useState<{ id: string; width: number } | null>(null);
  const shown = useMemo(() => (width ? { ...config, fields: changedFields(table, config.fields, [width.id], { width: width.width }) } : config), [config, width, table]);
  const columns = columnsOf(table, shown.fields);
  return (
    <Grid base={base} table={table} data={data} changes={changes} config={shown} isSearched={isSearched} onOpen={onOpen} onSummary={null}
      header={{
        onAddField: null, onMenu: null,
        onMove: (at, before) => { const id = columns[at]?.field.id; if (id) draft.change({ fields: movedFields(table, config.fields, id, columns[before]?.field.id ?? null) }); },
        onResize: (at, wide, isDone) => {
          const id = columns[at]?.field.id;
          if (!id) return;
          const rounded = Math.min(WIDEST, Math.round(wide));
          setWidth(isDone ? null : { id, width: rounded });
          if (isDone) draft.change({ fields: changedFields(table, config.fields, [id], { width: rounded }) });
        },
      }} />
  );
}
