import { createContext, useContext } from 'react';
import type { PointerEvent, ReactNode, Ref } from 'react';
import type { Id, PageSummary } from '@toastable/shared';

/** What of a page is open: a record, a list or chart on a dashboard, and what the reader has narrowed it down to. */
interface Spot { recordId: Id<'record'> | null; item: number | null; filter: string | null }
const NOWHERE: Spot = { recordId: null, item: null, filter: null };
/** Around a page: where it stands and how to get on from there. Reading keeps that in the address. Whoever builds a page can keep it to themselves. */
export interface PageWay {
  spot: Spot; go: (next: Partial<Spot>, options?: { replace?: boolean }) => void;
  /** The pages that this one can lead to, by name. */ pages: readonly PageSummary[]; openPage: (pageId: Id<'page'>) => void; /** For a link that can be opened in another tab. */ addressOf: (pageId: Id<'page'>) => string;
}
/** For whoever builds a dashboard: which part is chosen, and another one. */
export interface Picking {
  picked: number | null; onPick: (item: number) => void;
  /** What moves and resizes a part. Clicks in it don't choose anything. */ tools?: ((item: number) => ReactNode) | undefined; /** The parts are its children. */ grid?: Ref<HTMLDivElement>;
  /** Pressing the title of a part, which can become dragging it. */ onHold?: ((item: number) => (event: PointerEvent<HTMLElement>) => void) | undefined;
  /** The part that is dragged at the moment. Its frame shows where it would stand. */ lifted?: number | null; /** In which order the parts are drawn meanwhile. */ orderOf?: (item: number) => number | undefined;
  /** Where something new would stand. */ placeholder?: ReactNode; /** In place of a dashboard with nothing on it. */ blank?: ReactNode;
}
const PageWayContext = createContext<PageWay>({ spot: NOWHERE, go: () => {}, pages: [], openPage: () => {}, addressOf: () => '/' });
export const PageWayProvider = PageWayContext.Provider;
export const usePageWay = (): PageWay => useContext(PageWayContext);
