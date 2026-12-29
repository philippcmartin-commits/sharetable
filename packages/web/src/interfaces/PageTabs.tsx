import { useEffect, useRef } from 'react';
import { t } from '@toastable/shared';
import type { Id, PageSummary } from '@toastable/shared';
import { Icon } from '../parts/Icon.tsx';
import { PAGE_ICONS } from './pageIcons.ts';
import { PageLink } from './PageLink.tsx';
import styles from './PageTabs.module.css';

/** The pages of an interface beside each other, or one below the other at the side, which on a small screen is the same. It has to stand inside a `PageWayProvider`. */
export function PageTabs({ pages, pageId, at }: { pages: readonly PageSummary[]; pageId: Id<'page'>; at: 'top' | 'side' }) {
  const list = useRef<HTMLUListElement>(null);
  // On a phone the open one can stand further to the right.
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [pageId]);
  return pages.length > 1 && (
    <nav aria-label={t('Pages')} className={styles['tabs']} data-at={at}>
      <ul ref={list}>{pages.map(({ id, name, type }) => <li key={id}><PageLink pageId={id} isHere={id === pageId}><Icon name={PAGE_ICONS[type]} /><span>{name}</span></PageLink></li>)}</ul>
    </nav>
  );
}
