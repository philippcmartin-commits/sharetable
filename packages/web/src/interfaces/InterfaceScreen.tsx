import { lazy, Suspense, useEffect, useMemo } from 'react';
import { pictureAddress, shownLook, t } from '@toastable/shared';
import type { InterfaceSummary } from '@toastable/shared';
import { styleOf } from '../look/style.ts';
import { Banner } from '../looks/LookPictures.tsx';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { loadInterfaces, useInterfaces } from '../state/interfaces.ts';
import { goTo, interfacePlace, pathOf } from '../state/place.ts';
import type { InterfacePlace } from '../state/place.ts';
import { usePlain } from '../state/plain.ts';
import { InterfaceTiles } from './InterfaceTiles.tsx';
import { Page } from './Page.tsx';
import { PageNews } from './PageNews.tsx';
import { PageTabs } from './PageTabs.tsx';
import { usePage } from './usePage.ts';
import type { PageAt } from './usePage.ts';
import { PageWayProvider } from './way.ts';
import type { PageWay } from './way.ts';
import { may } from '../structure/rights.ts';
import { askPage } from './askPage.ts';
import { OutsideHead } from './OutsideHead.tsx';
import { ForBuilders } from './ForBuilders.tsx';
import { mayShare } from './share/rights.ts';
import styles from './InterfaceScreen.module.css';

const BuildScreen = lazy(() => import('./build/BuildScreen.tsx'));

/** The page of the address, or the first one. Whether something doesn't exist or is only closed for this person, they read the same. */
export default function InterfaceScreen({ place }: { place: InterfacePlace }) {
  const { baseId, interfaceId, pageId, isBuilding } = place;
  const { data, error } = useInterfaces();
  const chosen = interfaceId ? data?.find(({ id }) => id === interfaceId) : data?.length === 1 ? data[0] : undefined;
  const first = chosen?.pages[0];
  // The address says where one is, also when somebody came without a page.
  useEffect(() => { if (chosen && first && !pageId) goTo(interfacePlace(baseId, { interfaceId: chosen.id, pageId: first.id }), { replace: true }); }, [chosen, first, pageId, baseId]);
  const builds = chosen !== undefined && may(chosen, 'interface.edit');
  const page = chosen?.pages.find(({ id }) => id === pageId);
  const wantsBuilding = builds && page?.building?.isPublished === false;
  // There is nothing to read in a page that isn't published. And whoever can't build gets what readers get, also with the address of somebody who can.
  useEffect(() => { if (pageId && data && isBuilding !== (builds && (isBuilding || wantsBuilding))) goTo({ ...place, isBuilding: !isBuilding }, { replace: true }); }, [pageId, data, isBuilding, builds, wantsBuilding, place]);
  if (pageId && isBuilding) return builds ? <Suspense fallback={<Loading />}><BuildScreen key={pageId} place={place} pageId={pageId} inside={chosen} /></Suspense> : !data && error ? <Failed error={error}
    onRetry={() => { void loadInterfaces(); }} /> : <Loading />;
  // With a page the list isn't needed. A page that was just taken back isn't in it any more, but somebody can be writing there.
  if (interfaceId && pageId) return <OpenPage key={`${baseId} ${pageId}`} at={{ baseId, interfaceId, pageId, isDraft: false }} place={place} inside={chosen} />;
  if (!data) return error ? <Failed error={error} onRetry={() => { void loadInterfaces(); }} /> : <Loading />;
  if (chosen) return first ? <Loading /> : <Empty title={chosen.name}><p>{t('This interface has no page yet.')}</p>{builds && <Button look="main" onClick={() => { askPage({ kind: 'newPage', baseId, inside: chosen });
    }}>{t('Make the first page')}</Button>}</Empty>;
  if (interfaceId || data.length === 0) return <NotFound />;
  return <div className={styles['choice']}><h1>{t('Interfaces')}</h1><InterfaceTiles interfaces={data} /></div>;
}
const NotFound = () => <Empty title={t('Not found')}><p>{t('There is nothing here, or you can\'t open it. Whoever sent you here can check the address and your access.')}</p></Empty>;

function OpenPage({ at, place, inside }: { at: PageAt; place: InterfacePlace; inside: InterfaceSummary | undefined }) {
  const open = usePage(at);
  const { page, error, isGone, reload } = open;
  const isPlain = usePlain();
  const way = useMemo((): PageWay => {
    const { recordId, item, filter } = place;
    const to = (pageId: InterfacePlace['pageId']): InterfacePlace => interfacePlace(place.baseId, { interfaceId: place.interfaceId, pageId });
    return {
      spot: { recordId, item, filter }, go: (next, options) => { goTo({ ...place, ...next }, options); }, pages: inside?.pages ?? [],
      openPage: (pageId) => { goTo(to(pageId)); }, addressOf: (pageId) => pathOf(to(pageId)),
    };
  }, [place, inside]);
  if (!page) return isGone ? <NotFound /> : error !== null ? <Failed error={error} onRetry={reload} /> : <Loading />;
  const isWhole = !isPlain && inside !== undefined;
  const look = inside?.look && shownLook(inside.look, (id) => pictureAddress(place.baseId, id));
  return (
    <div className={styles['look']} data-ground={look?.background} style={styleOf(look)}><PageWayProvider value={way}>
      {isWhole && (may(inside, 'interface.edit') || mayShare(inside)) && !isGone && <ForBuilders inside={inside} place={place} page={inside.pages.find(({ id }) => id === at.pageId)} />}
      {isWhole && <OutsideHead inside={inside} />}
      {!isPlain && <Banner look={look} />}
      {isWhole && inside.navigation === 'top' && inside.pages.length > 1 && <div className={styles['tabs']}><PageTabs pages={inside.pages} pageId={at.pageId} at="top" /></div>}
      <PageNews of={open} className={styles['above']} />
      <Page page={page} way={way} />
    </PageWayProvider></div>
  );
}
