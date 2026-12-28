import { useEffect, useRef } from 'react';
import type { Id } from '@sharetable/shared';
import { Board } from '../../boards/Board.tsx';
import { GridCards } from '../../boards/GridCards.tsx';
import { Outdated } from '../../view/Outdated.tsx';
import type { OpenTable } from '../../view/useOpenTable.ts';
import { PageGrid } from './PageGrid.tsx';
import type { PageTable } from './pageRecords.ts';

/** The records of a page as it wants them: grid, stacks, calendar or cards. `asCards`: a grid has too little room here. */
export function PageBoard({ records: { base, table, view }, open, search, asCards, onOpen }: { records: PageTable; open: OpenTable; search: string; asCards: boolean; onOpen: (recordId: Id<'record'>) => void }) {
  const props = { base, table, view, open, search, onOpen };
  const { config, data } = open;
  const shown = useRef(view.revision);
  useEffect(() => { if (shown.current !== view.revision) { shown.current = view.revision; data.refresh(); } }, [view.revision, data]);
  return (
    <>
      <Outdated data={data} />
      {config.type !== 'grid' ? <Board {...props} config={config} /> : asCards ? <GridCards {...props} config={config} /> : <PageGrid isSearched={props.search !== ''} base={base} table={table} open={open} config={config} onOpen={onOpen} />}
    </>
  );
}
