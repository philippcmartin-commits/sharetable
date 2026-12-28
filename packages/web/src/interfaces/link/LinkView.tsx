import { useEffect, useMemo, useState } from 'react';
import { VIEW_LINK, t } from '@sharetable/shared';
import type { Id, OpenedView } from '@sharetable/shared';
import { Icon } from '../../parts/Icon.tsx';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { ErrorBoundary } from '../../shell/ErrorBoundary.tsx';
import { live } from '../../state/live.ts';
import { useStore } from '../../state/store.ts';
import { Page } from '../Page.tsx';
import { PAGE_ICONS } from '../pageIcons.ts';
import { PageLink } from '../PageLink.tsx';
import { usePage } from '../usePage.ts';
import { PageWayProvider } from '../way.ts';
import type { PageWay } from '../way.ts';
import { Closed } from './Closed.tsx';
import { NOWHERE, addressIn } from './place.ts';
import type { PlaceByLink } from './place.ts';
import { StrangerProvider } from './stranger.ts';
import { Visit } from './Visit.ts';
import styles from './LinkView.module.css';

interface Props { secret: string; at: PlaceByLink; go: (to: PlaceByLink, options?: { replace?: boolean }) => void; /** What the tab of the browser can say. */ onNamed?: ((name: string) => void) | undefined }
/** The pages of an interface for whoever has the link: nothing of the app around them, and nothing that changes anything. */
export function LinkView({ secret, at, go, onNamed }: Props) {
  const [visit, setVisit] = useState<Visit | null>(null);
  useEffect(() => {
    const next = new Visit(secret);
    setVisit(next);
    void next.open();
    return () => { next.leave(); };
  }, [secret]);
  return visit ? <StrangerProvider value><Visited visit={visit} secret={secret} at={at} go={go} onNamed={onNamed} /></StrangerProvider> : <Loading />;
}
function Visited({ visit, secret, at, go, onNamed }: Props & { visit: Visit }) {
  const now = useStore(visit.state);
  const isOpen = now.state === 'open';
  useEffect(() => {
    if (!isOpen) return undefined;
    // Nobody tells a stranger what has changed. While somebody looks at the page it asks now and then, and first whether the link is still open.
    const refresh = (): void => { if (document.visibilityState === 'visible') void visit.lookAgain().then((isStillOpen) => { if (isStillOpen) live.againByLink(); }); };
    const timer = setInterval(refresh, VIEW_LINK.againSeconds * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [visit, isOpen]);
  const pages = isOpen ? now.pages : [];
  const page = pages.find(({ id }) => id === at.pageId) ?? pages[0];
  const title = isOpen ? [page?.name, now.name].filter(Boolean).join(' · ') : '';
  useEffect(() => { onNamed?.(title); }, [onNamed, title]);
  switch (now.state) {
    case 'loading': return <Loading />;
    case 'failed': return <Failed error={now.error} onRetry={() => { void visit.open(); }} />;
    case 'closed': return <Closed onEnter={(password) => visit.enter(password)} />;
    case 'open': return page ? <Opened name={now.name} pages={pages} pageId={page.id} handle={visit.handle} secret={secret} at={at} go={go} /> : <Closed onEnter={(password) => visit.enter(password)} />;
  }
}
function Opened({ name, pages, pageId, handle, secret, at, go }: Pick<Props, 'secret' | 'at' | 'go'> & { name: string; pages: OpenedView['pages']; pageId: Id<'page'>; handle: Id<'base'> }) {
  const way = useMemo((): PageWay => {
    // What was open belonged to another page if this one isn't the one of the address.
    const spot = at.pageId === null || at.pageId === pageId ? at.spot : NOWHERE;
    return {
      spot, go: (next, options) => { go({ pageId, spot: { ...spot, ...next } }, options); }, pages,
      openPage: (to) => { go({ pageId: to, spot: NOWHERE }); }, addressOf: (to) => addressIn(secret, to),
    };
  }, [pages, pageId, secret, at, go]);
  return (
    <PageWayProvider value={way}>
      <header className={styles['head']}>
        <p>{name}</p>
        {pages.length > 1 && (
          <nav aria-label={t('Pages')}><ul>{pages.map((one) => (
            <li key={one.id}><PageLink pageId={one.id} isHere={one.id === pageId}><Icon name={PAGE_ICONS[one.type]} /><span>{one.name}</span></PageLink></li>
          ))}</ul></nav>
        )}
      </header>
      <div className={styles['page']}><ErrorBoundary key={pageId}><OnePage key={pageId} handle={handle} pageId={pageId} way={way} /></ErrorBoundary></div>
    </PageWayProvider>
  );
}
function OnePage({ handle, pageId, way }: { handle: Id<'base'>; pageId: Id<'page'>; way: PageWay }) {
  const { page, error, isGone, reload } = usePage({ baseId: handle, interfaceId: handle as string as Id<'interface'>, pageId, isDraft: false });
  if (isGone) return <Empty title={t('Not found')}><p>{t('This page can\'t be seen any more.')}</p></Empty>;
  return page ? <Page page={page} way={way} /> : error !== null ? <Failed error={error} onRetry={reload} /> : <Loading />;
}
