import { lazy, Suspense, useLayoutEffect } from 'react';
import { Loading } from '../parts/Loading.tsx';
import { lackOf } from './fits.ts';
import { Missing } from './Missing.tsx';
import { Ready } from './Ready.tsx';
import type { BoardProps } from './useBoard.ts';

const Kanban = lazy(() => import('./kanban/Kanban.tsx'));
const Calendar = lazy(() => import('./calendar/Calendar.tsx'));
const Gallery = lazy(() => import('./gallery/Gallery.tsx'));
const Timeline = lazy(() => import('./timeline/Timeline.tsx'));

/** Every view that isn't a grid. Each is loaded when the first one of its kind is opened. */
export function Board(props: BoardProps) {
  const { base, table, open: { data }, config } = props;
  const lack = lackOf(config, table, base);
  const hasDates = config.type === 'calendar' || config.type === 'timeline';
  // Without this the whole table would be opened before the calendar says which weeks it shows. Before the effects, because one of them opens the list.
  useLayoutEffect(() => { data.narrow(hasDates ? 'later' : null); }, [data, hasDates]);
  if (lack) return <Missing {...props} lack={lack} />;
  return (
    <Suspense fallback={<Loading />}>
      {config.type === 'kanban' && <Ready open={props.open}><Kanban {...props} config={config} /></Ready>}
      {config.type === 'calendar' && <Calendar {...props} config={config} />}
      {config.type === 'gallery' && <Ready open={props.open}><Gallery {...props} config={config} /></Ready>}
      {config.type === 'timeline' && <Timeline {...props} config={config} />}
    </Suspense>
  );
}
