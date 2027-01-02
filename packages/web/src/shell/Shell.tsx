import { lazy, Suspense, useEffect } from 'react';
import { t } from '@toastable/shared';
import type { SessionInfo } from '@toastable/shared';
import { Bell } from '../inbox/Bell.tsx';
import { IconButton } from '../parts/Button.tsx';
import { forgetChanges } from '../table/openChanges.ts';
import { AskDelete } from '../view/AskDelete.tsx';
import { followMoves } from '../moving/moves.ts';
import { TablePage } from '../view/TablePage.tsx';
import { Unsettled } from '../view/Unsettled.tsx';
import { Loading } from '../parts/Loading.tsx';
import { ClickAsked } from '../clicks/ClickAsked.tsx';
import { ReportAsked } from '../reports/ReportAsked.tsx';
import { FaultBoundary } from '../reports/FaultBoundary.tsx';
import { followInbox } from '../state/inbox.ts';
import { Jump } from '../jump/Jump.tsx';
import { isJumping, useJumpKey } from '../jump/jumping.ts';
import { useKeepOpened } from '../jump/opened.ts';
import { leaveInterfaces } from '../interfaces/askPage.ts';
import { openInterfaces } from '../state/interfaces.ts';
import { usePlace } from '../state/place.ts';
import { setPlain, usePlain } from '../state/plain.ts';
import type { Place } from '../state/place.ts';
import { forgetPlaces, loadWorkspaces, openBase, useBase } from '../state/places.ts';
import { useStore } from '../state/store.ts';
import { Asked } from './Asked.tsx';
import { answered, leaveBase } from './asked.ts';
import { EmptyBase } from './EmptyBase.tsx';
import { Home } from './Home.tsx';
import { PlainBack } from './PlainBack.tsx';
import { canBePlain } from './canBePlain.ts';
import { Sidebar } from './Sidebar.tsx';
import { RestoredCopy } from './RestoredCopy.tsx';
import { SignOut } from './SignOut.tsx';
import { useSidebar } from './useSidebar.ts';
import { useSidebarKey } from './useSidebarKey.ts';
import { useTitle } from './useTitle.ts';
import { ViewingAs } from './ViewingAs.tsx';
import styles from './Shell.module.css';

const PlaceScreen = lazy(() => import('../extensions/inBase/PlaceScreen.tsx'));
const Extensions = lazy(() => import('../extensions/workshop/Extensions.tsx'));
const Account = lazy(() => import('../account/Account.tsx'));
const Automations = lazy(() => import('../automations/Automations.tsx'));
const Admin = lazy(() => import('../admin/Admin.tsx'));
const ApiPage = lazy(() => import('../apiPage/ApiPage.tsx'));
const InterfaceScreen = lazy(() => import('../interfaces/InterfaceScreen.tsx'));
const BaseAccess = lazy(() => import('../access/Access.tsx'));
const WorkspaceAccess = lazy(() => import('../access/workspace/WorkspaceAccess.tsx'));
const Arrival = lazy(() => import('../moving/arrival/Arrival.tsx'));
const MovingIn = lazy(() => import('../movingIn/MovingIn.tsx'));
const Snapshots = lazy(() => import('../moving/snapshots/Snapshots.tsx'));
const Syncs = lazy(() => import('../syncs/Syncs.tsx'));
const BaseTrash = lazy(() => import('../trash/BaseTrash.tsx'));
const Overview = lazy(() => import('../overview/Overview.tsx'));
const Help = lazy(() => import('../help/Help.tsx'));
const FirstSteps = lazy(() => import('../firstSteps/FirstSteps.tsx'));
const WhatsNew = lazy(() => import('../whatsNew/WhatsNew.tsx'));

/** Sidebar on the left, the place one is at on the right. On small screens the sidebar lies over it. `isCovered`: nobody may see it now. */
export function Shell({ info, isCovered }: { info: SessionInfo; isCovered: boolean }) {
  const place = usePlace();
  const sidebar = useSidebar(place, info.user.id);
  const { isOver, show, hide } = sidebar;
  const isPlain = usePlain() && canBePlain(place);
  const isOpen = sidebar.isOpen && !isPlain;
  const isAsking = useStore(isJumping);
  useJumpKey();
  useKeepOpened(info, place);
  useSidebarKey(() => { if (isPlain) setPlain(false); if (isOpen) hide(); else show(); });
  useEffect(() => { void loadWorkspaces(); return forgetPlaces; }, []);
  useEffect(() => forgetChanges, []);
  // After forgetting the places, which ends the connection.
  useEffect(followInbox, []);
  useEffect(followMoves, []);
  useTitle(isCovered);
  // Whoever builds a page needs the tables behind it.
  const onlyInterfaces = place.page === 'interface' && !place.isBuilding;
  const baseId = place.page === 'base' || place.page === 'interface' ? place.baseId : null;
  useEffect(() => { openBase(baseId, { onlyInterfaces }); leaveBase(onlyInterfaces ? null : baseId); }, [baseId, onlyInterfaces]);
  useEffect(() => { openInterfaces(baseId); leaveInterfaces(baseId); }, [baseId]);
  useEffect(() => () => { openInterfaces(null); }, []);
  useEffect(() => answered, []);
  return (
    <div className={styles['frame']}>
      <a href="#main" className={styles['skip']} onClick={(event) => { event.preventDefault(); document.getElementById('main')?.focus(); }}>{t('Skip to content')}</a>
      {info.viewingAs && <ViewingAs as={info.viewingAs} />}
      {info.isRestoredCopy && <RestoredCopy />}
      <div className={styles['shell']} data-sidebar={isOpen ? 'open' : isPlain ? 'none' : 'closed'}>
        {isPlain && <PlainBack />}
        {isOpen && <Sidebar info={info} onHide={hide} />}
        {isOpen && <div className={styles['veil']} onClick={hide} />}
        <main id="main" tabIndex={-1} inert={isOver && !isPlain} className={styles['main']}>
          {!isOpen && !isPlain && <div className={styles['show']}><IconButton id="show-sidebar" icon="sidebar" label={t('Show sidebar')} aria-keyshortcuts="Control+B" onClick={show} /><Bell mayRead={!info.viewingAs} /></div>}
          <Unsettled />
          <FaultBoundary key={`${place.page} ${baseId}`}><Suspense fallback={<Loading />}><Here info={info} /></Suspense></FaultBoundary>
        </main>
      </div>
      <Asked />
      {isAsking && <Jump info={info} />}
      <AskDelete />
      <SignOut />
      <ReportAsked />
      <ClickAsked />
    </div>
  );
}
function Here({ info }: { info: SessionInfo }) {
  const place = usePlace();
  switch (place.page) {
    case 'account': return <Account />;
    case 'admin': return <Admin />;
    case 'firstSteps': return info.canManageSettings ? <FirstSteps place={place} mayManageUsers={info.canManageUsers} /> : <Home />;
    case 'help': return <Help hasNews={info.installed !== null} />;
    // Whoever isn't told which version runs doesn't learn either that there is such a page.
    case 'whatsNew': return info.installed ? <WhatsNew info={info} /> : <Home />;
    case 'overview': return <Overview place={place} />;
    case 'workspaceAccess': return <WorkspaceAccess key={place.workspaceId} workspaceId={place.workspaceId} />;
    case 'extensions': return <Extensions place={place} />;
    case 'movingIn': return <MovingIn place={place} />;
    case 'interface': return <InterfaceScreen place={place} />;
    case 'base':
      switch (place.part) {
        case 'tables': return <Tables place={place} />;
        case 'extension': return place.extensionPlaceId ? <PlaceScreen extensionPlaceId={place.extensionPlaceId} /> : <Home />;
        case 'automations': return <Automations />;
        case 'access': return <BaseAccess />;
        case 'trash': return <BaseTrash />;
        case 'api': return <ApiPage />;
        case 'snapshots': return <Snapshots />;
        case 'syncs': return <Syncs />;
        case 'arrival': return <Arrival />;
        default: return <Home />;
      }
    default: return <Home />;
  }
}
function Tables({ place }: { place: Extract<Place, { page: 'base' }> }) {
  const { data, error } = useBase();
  return data?.tables.length === 0 && error === null ? <EmptyBase base={data} place={place} /> : <TablePage place={place} />;
}
