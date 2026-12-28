import { useEffect } from 'react';
import type { Id, PageSource, PageView } from '@sharetable/shared';
import { usePage } from '../usePage.ts';
import type { OpenPage } from '../usePage.ts';

/** `isNamed`: the list names a page for its records. Otherwise a record shows what the list shows. */
export type Detail = OpenPage & { isNamed: boolean };
/** The page that opens for a record of a list. `isWanted`: false saves a dashboard from loading it for each of its lists. */
export function useDetail(page: PageView, isDraft: boolean, { detailPageId }: PageSource, recordId: Id<'record'> | null, isWanted = true): Detail {
  const open = usePage(detailPageId && isWanted ? { baseId: page.baseId, interfaceId: page.interfaceId, pageId: detailPageId, isDraft } : null);
  const { newer, isGone, takeNewer } = open;
  const isBehind = newer !== null || (isGone && open.page !== null);
  // While somebody writes in a record its page stays as it was. With the next record it is the new one.
  useEffect(() => { if (isBehind) takeNewer(); }, [recordId]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...open, isNamed: detailPageId !== null };
}
