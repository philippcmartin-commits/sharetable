import type { ReactNode } from 'react';
import type { Id } from '@sharetable/shared';
import { usePageWay } from './way.ts';

/** To another page of the same interface. With Ctrl or the middle button it opens in a new tab, like any link. */
export function PageLink({ pageId, isHere = false, children }: { pageId: Id<'page'>; /** It is the one that is open. */ isHere?: boolean; children: ReactNode }) {
  const { addressOf, openPage } = usePageWay();
  return (
    <a href={addressOf(pageId)} aria-current={isHere ? 'page' : undefined} onClick={(event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      openPage(pageId);
    }}>{children}</a>
  );
}
