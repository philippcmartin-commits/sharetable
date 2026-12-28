import { useEffect, useState } from 'react';
import type { Id } from '@sharetable/shared';
import type { Changes } from '../../table/Changes.ts';
import { changesOf } from '../../table/openChanges.ts';
import { TableData } from '../../table/TableData.ts';

/** For one record that is open without a list: only what is followed is loaded. null: only for the moment before the first effect. */
export function useRecordStore(baseId: Id<'base'>, tableId: Id<'table'>): { data: TableData; changes: Changes } | null {
  const [store, setStore] = useState<{ data: TableData; changes: Changes } | null>(null);
  useEffect(() => {
    const data = new TableData(baseId, tableId);
    const changes = changesOf({ baseId, tableId });
    const detach = changes.attach(data);
    setStore({ data, changes });
    return () => { detach(); data.close(); };
  }, [baseId, tableId]);
  return store;
}
