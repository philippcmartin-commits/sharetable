import { lazy, Suspense, useLayoutEffect, useMemo } from 'react';
import type { GridConfig } from '../grid/columns.ts';
import { Loading } from '../parts/Loading.tsx';
import { firstFields } from './cards/cardFields.ts';
import { Ready } from './Ready.tsx';
import type { BoardProps } from './useBoard.ts';

const Gallery = lazy(() => import('./gallery/Gallery.tsx'));
/** Fields on a card, besides the name. */
const MOST = 4;

/** The records of a grid as cards, for screens that are too small for columns. In place of the grid and never beside it: both say which part of the list is loaded. */
export function GridCards(props: BoardProps<GridConfig>) {
  const { table, open: { data }, config } = props;
  const cards = useMemo(() => ({ ...config, type: 'gallery' as const, coverFieldId: null, fields: firstFields(table, config.fields, MOST) }), [table, config]);
  useLayoutEffect(() => { data.narrow(null); }, [data]);
  return <Suspense fallback={<Loading />}><Ready open={props.open}><Gallery {...props} config={cards} /></Ready></Suspense>;
}
