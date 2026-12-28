import { useEffect, useMemo, useState } from 'react';
import type { BaseDescription, TableDescription, ViewDescription } from '@sharetable/shared';
import { columnsOf } from '../grid/columns.ts';
import { useStore } from '../state/store.ts';
import type { Changes } from '../table/Changes.ts';
import { changesOf } from '../table/openChanges.ts';
import { TableData } from '../table/TableData.ts';
import { askFor } from '../table/viewConfig.ts';
import type { ListConfig } from '../table/viewConfig.ts';
import { withoutGone } from '../table/viewFields.ts';
import { ViewDraft } from '../table/ViewDraft.ts';

export interface OpenTable { data: TableData; changes: Changes; draft: ViewDraft<ListConfig>; config: ListConfig; isChanged: boolean; /** Only this person sees the changes. */ isOwn: boolean; error: unknown }
/**
 * The store of the open table with the settings of its view. Mount it with the ID of the table and view as `key`, so that another view
 * begins anew. null: only for the moment before the first effect.
 */
export function useOpenTable(base: BaseDescription, table: TableDescription, view: ViewDescription, saved: ListConfig, search: string): OpenTable | null {
  const [open, setOpen] = useState<{ data: TableData; changes: Changes } | null>(null);
  const [draft] = useState(() => new ViewDraft<ListConfig>(base.id, table, view, saved));
  const { config: drafted, isChanged, isOwn, error } = useStore(draft.state);
  // A deleted field keeps its place in the view for a while, so it is where it was after "undo".
  const config = useMemo(() => (view.state === 'complete' ? withoutGone(drafted, table.fields) : drafted), [drafted, view.state, table.fields]);
  // Made in an effect and not while drawing: React may draw something and throw it away, and then nobody would close it.
  useEffect(() => {
    const data = new TableData(base.id, table.id);
    // The changes outlive this screen, and with them what can be undone.
    const changes = changesOf({ baseId: base.id, tableId: table.id });
    const detach = changes.attach(data);
    setOpen({ data, changes });
    return () => { detach(); data.close(); };
  }, [base.id, table.id]);
  useEffect(() => () => { draft.close(); }, [draft]);
  useEffect(() => { draft.update(table, view, saved); }, [draft, table, view, saved]);
  const wish = useMemo(() => askFor(table, view, config, columnsOf(table, config.fields).map(({ field }) => field.id), search), [table, view, config, search]);
  useEffect(() => { open?.data.show(wish.ask, wish.deciding); }, [open, wish]);
  return open && { ...open, draft, config, isChanged, isOwn, error };
}
