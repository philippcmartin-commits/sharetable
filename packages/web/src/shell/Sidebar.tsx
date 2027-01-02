import { useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, SessionInfo, WorkspaceSummary } from '@toastable/shared';
import { Bell } from '../inbox/Bell.tsx';
import mark from '../look/mark-small.svg';
import { isJumping } from '../jump/jumping.ts';
import { styleOf } from '../look/style.ts';
import { BaseMark } from '../looks/BaseMark.tsx';
import { focusPage } from '../parts/focusBack.ts';
import { IconButton } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Menu, MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { askReport } from '../reports/ReportAsked.tsx';
import { basePlace, goTo, usePlace } from '../state/place.ts';
import { setPlain } from '../state/plain.ts';
import { useBase, useWorkspaces } from '../state/places.ts';
import { setTheme, useTheme } from '../state/theme.ts';
import { baseMenu } from '../structure/placeMenus.ts';
import { useMayMakeBase } from '../structure/rights.ts';
import { hasNews, sawNews, useNews } from '../whatsNew/seen.ts';
import { askAbout } from './asked.ts';
import { BaseTree } from './BaseTree.tsx';
import { canBePlain } from './canBePlain.ts';
import { Go } from './Go.tsx';
import { InterfaceSwitcher, InterfaceTree } from './InterfaceTree.tsx';
import { useIsOutside } from './outside.ts';
import { askSignOut } from './SignOut.tsx';
import styles from './Sidebar.module.css';

export function Sidebar({ info, onHide }: { info: SessionInfo; onHide: () => void }) {
  const place = usePlace();
  const base = useBase();
  const isOutside = useIsOutside();
  const accent = place.page === 'base' ? base.data?.look?.accent : undefined;
  return (
    <nav id="sidebar" tabIndex={-1} aria-label={place.page === 'interface' ? t('Pages') : t('Workspaces and tables')} className={styles['sidebar']}>
      <header data-tinted={accent ? '' : undefined} style={accent ? styleOf({ accent }) : undefined}>
        <Go to={{ page: 'home' }} label={isOutside ? t('Shared with you') : t('All workspaces')} className={styles['mark']}><img src={mark} alt="" width="22" height="22" /></Go>
        {place.page === 'base' && base.data ? <><BaseSwitcher base={base.data} /><BaseMenu base={base.data} /></> : place.page === 'interface' ? <InterfaceSwitcher place={place} />
          : <strong className={styles['name']}>{/* no text */}Toastable</strong>}
        <IconButton icon="sidebar" label={t('Hide sidebar')} aria-keyshortcuts="Control+B" onClick={onHide} />
      </header>
      {!isOutside && <button type="button" className={styles['jump']} aria-keyshortcuts="Control+K" onClick={() => { isJumping.set(true); }}><Icon name="search" /><span>{t('Jump to …')}</span><kbd>{t('Ctrl+K')}</kbd></button>}
      <div className={styles['middle']}>{place.page === 'base' && base.data ? <BaseTree base={base.data} place={place} /> : place.page === 'interface' ? <InterfaceTree place={place} /> : <Workspaces />}</div>
      <Person info={info} />
    </nav>
  );
}
/** Without those in which somebody only has interfaces: they have no name, and the start page has their interfaces. */
const openBases = ({ bases }: WorkspaceSummary): WorkspaceSummary['bases'] => bases.filter(({ onlyInterfaces }) => !onlyInterfaces);
/** What can be done with the open base as a whole. */
function BaseMenu({ base }: { base: BaseDescription }) {
  const ask = askAbout(base);
  const mayMakeBase = useMayMakeBase(base.workspaceId);
  return (
    <MenuButton label={t('More about the base {name}', { name: base.name })}
      items={[{ label: t('Notifications'), icon: 'bell', onSelect: () => { ask({ kind: 'notifications' }); } }, ...baseMenu(base, ask, mayMakeBase)]} />
  );
}
function BaseSwitcher({ base: { id, name, look } }: { base: BaseDescription }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const { data } = useWorkspaces();
  const items: MenuItem[] = [
    ...(data ?? []).flatMap((workspace) => openBases(workspace).map((base, index): MenuItem => (
      { label: base.name, icon: 'table', line: index === 0, hint: workspace.name, onSelect: () => { goTo(basePlace(base.id)); } }))),
    { label: t('All workspaces'), icon: 'home', line: true, onSelect: () => { goTo({ page: 'home' }); } },
  ];
  return (
    <>
      <button type="button" className={styles['switcher']} aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(event) => { setAnchor(event.currentTarget); }}>
        {look && <BaseMark base={{ id, look }} />}<span>{name}</span><Icon name="down" size={12} /></button>
      {anchor && <Menu anchor={anchor} label={t('Open another base')} items={items} onClose={() => { setAnchor(null); }} />}
    </>
  );
}
function Workspaces() {
  const { data } = useWorkspaces();
  return (
    <ul className={styles['list']}>
      {data?.filter(({ name }) => name !== '').map((workspace) => (
        <li key={workspace.id}>
          <h2>{workspace.name}</h2>
          <ul>{openBases(workspace).map((base) => <li key={base.id}><Go to={basePlace(base.id)} className={styles['entry']}><BaseMark base={base} /><span>{base.name}</span></Go></li>)}</ul>
        </li>
      ))}
      {data?.some(({ bases }) => bases.some(({ onlyInterfaces }) => onlyInterfaces)) && <li><Go to={{ page: 'home' }} className={styles['entry']}><Icon name="screen" /><span>{t('Shared with you')}</span></Go></li>}
    </ul>
  );
}
function Person({ info }: { info: SessionInfo }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const isNew = useNews(info);
  /** For as long as the menu is open: the dot leads from the name to the entry, and then it has done its work. */
  const [isNewInMenu, setNewInMenu] = useState(false);
  const theme = useTheme();
  const place = usePlace();
  const canManage = info.canManageUsers || info.canManageSettings;
  const items: MenuItem[] = [
    { label: t('Your account'), icon: 'person', onSelect: () => { goTo({ page: 'account' }); } },
    { label: t('Help'), onSelect: () => { goTo({ page: 'help', topic: null }); } },
    ...(info.installed?.reportsTo ? [{ label: t('Report a problem'), onSelect: askReport }] : []),
    ...(info.installed ? [{ label: t('What’s new'), isNew: isNewInMenu, onSelect: () => { goTo({ page: 'whatsNew' }); } }] : []),
    ...(canManage ? [{ label: t('Users and settings'), icon: 'gear', onSelect: () => { goTo({ page: 'admin', section: info.canManageUsers ? 'users' : 'settings' }); } } as const] : []),
    ...(canBePlain(place) ? [{ label: t('Only this page'), icon: 'expand', line: true, onSelect: () => { setPlain(true); focusPage(); } } as const] : []),
    { label: t('Light'), line: true, checked: theme === 'light', onSelect: () => { setTheme('light'); } },
    { label: t('Dark'), checked: theme === 'dark', onSelect: () => { setTheme('dark'); } },
    { label: t('As the system'), checked: theme === 'system', onSelect: () => { setTheme('system'); } },
    { label: t('Sign out'), icon: 'leave', line: true, onSelect: askSignOut },
  ];
  return (
    <footer>
      <div className={styles['person']}>
        <button type="button" className={styles['entry']} aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(event) => { setNewInMenu(hasNews(info)); sawNews(info); setAnchor(event.currentTarget); }}>
          <Icon name="person" /><span>{info.user.name}</span>{isNew && <i role="img" aria-label={t('There is something new in Toastable')} className={styles['dot']} />}
        </button>
        <Bell mayRead={!info.viewingAs} />
      </div>
      {anchor && <Menu anchor={anchor} label={t('Your account')} items={items} onClose={() => { setAnchor(null); }} />}
    </footer>
  );
}
