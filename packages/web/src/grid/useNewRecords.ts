import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { t } from '@toastable/shared';
import type { Id, ListGroup, TableDescription } from '@toastable/shared';
import { isWritable } from '../fields/fieldTypes.ts';
import { say } from '../parts/Toasts.tsx';
import type { Changes } from '../table/Changes.ts';
import { needFew } from '../table/duplicating.ts';
import type { TableData } from '../table/TableData.ts';
import { defaultsFor } from '../table/viewConfig.ts';
import type { Column, GridConfig } from './columns.ts';
import { groupPath } from './groupPath.ts';
import { only } from './selection.ts';
import type { Selection, Spot } from './selection.ts';
import { TypeAhead } from './typeAhead.ts';
import type { BlockWork } from './useBlock.ts';

interface Tools {
  table: TableDescription; data: TableData; changes: Changes; config: GridConfig; columns: readonly Column[]; block: BlockWork; isEditing: boolean; /** Of the grid. */ focus: () => void; active: Spot | null;
  /** What was edited last may move again. */ letGo: () => void;
  select: (next: Selection) => void; /** The selection goes with this record. */ stayWith: (id: string) => void; show: (spot: Spot) => void; begin: (spot: Spot, start: string | null) => void;
}
/** Making records in the grid: an empty one in a group or in the list, and copies. */
export function useNewRecords(tools: Tools) {
  const latest = useRef(tools);
  latest.current = tools;
  const [ahead] = useState(() => new TypeAhead());
  const { active, data: list } = tools;
  // Only when the chosen cell is another one. A new list alone moves the records first and the selection after them.
  useEffect(() => { list.fresh.at(active && (list.at(active.place)?.id ?? null), 'chosen'); }, [active, list]);

  /** Goes to a record that was just made. null: it isn't on the screen, and the person has been told why. */
  const goTo = async (id: string, column: number): Promise<Spot | null> => {
    const { data, letGo, stayWith, select } = latest.current;
    letGo();
    data.fresh.made(id, 'chosen');
    await data.reopen(id as Id<'record'>);
    const place = data.placeOf(id);
    if (place === null) { say(data.state.get().isOutdated ? t('The record was created.') : t('The record was created, but the filter of this view hides it.')); return null; }
    stayWith(id);
    select(only({ place, column }));
    requestAnimationFrame(() => { latest.current.show({ place, column }); });
    return { place, column };
  };
  return {
    ahead,
    add(into: ListGroup | null): void {
      ahead.wait();
      let isPlaced = false;
      const { table, data, changes, config, block, isEditing, focus } = latest.current;
      // At once, because the button that was clicked would swallow what is typed until the record is here, and take a space for another click.
      if (!isEditing) focus();
      const { head } = data.state.get();
      const values = into && head?.groups ? groupPath(head.groups, into).map((one, index) => ({ fieldId: config.group[index]?.fieldId as Id<'field'>, value: one.value })) : [];
      void block.run(async () => {
        const [created] = await changes.create([defaultsFor(table, config, values)]);
        if (!created) { say(t('The record was created, but the filter of this view hides it.')); return; }
        if (latest.current.isEditing) { data.refresh(); say(t('The record was created.')); return; }
        const spot = await goTo(created.id, 0);
        if (!spot) return;
        isPlaced = true;
        requestAnimationFrame(() => {
          const typed = ahead.take();
          const [first] = latest.current.columns;
          // At once, so that the next key is for the editor.
          if (first && isWritable(first.field)) flushSync(() => { latest.current.begin(spot, typed); });
        });
      }).finally(() => { if (!isPlaced) ahead.take(); });
    },
    /** `column`: where the selection goes on in the copy. */
    async duplicate(ids: readonly string[], column = 0): Promise<boolean> {
      const { block, data } = latest.current;
      return block.run(async () => {
        needFew(ids);
        const [first] = await block.duplicate(ids);
        if (!first || latest.current.isEditing) { data.refresh(); return; }
        await goTo(first.id, column);
      });
    },
  };
}
