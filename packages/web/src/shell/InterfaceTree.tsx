import { lazy, Suspense, useState } from 'react';
import { t } from '@toastable/shared';
import type { Id, InterfaceSummary } from '@toastable/shared';
import { InterfaceMark } from '../interfaces/InterfaceMark.tsx';
import { PAGE_ICONS } from '../interfaces/pageIcons.ts';
import { Icon } from '../parts/Icon.tsx';
import { Menu, MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { tell } from '../parts/Toasts.tsx';
import { loadInterfaces, useInterfaces } from '../state/interfaces.ts';
import { basePlace, goTo, interfacePlace } from '../state/place.ts';
import type { InterfacePlace } from '../state/place.ts';
import { useWorkspaces } from '../state/places.ts';
import { call } from '../api/call.ts';
import { moveItems } from '../structure/placeMenus.ts';
import { may } from '../structure/rights.ts';
import { Go } from './Go.tsx';
import { useIsOutside, useOnlyBase } from './outside.ts';
import { useDragOrder } from './useDragOrder.ts';
import own from './BaseTree.module.css';
import styles from './Sidebar.module.css';

const PageTree = lazy(() => import('../interfaces/build/pages/PageTree.tsx'));

const openOne = (interfaces: readonly InterfaceSummary[] | null, { interfaceId }: InterfacePlace): InterfaceSummary | undefined =>
  (interfaceId ? interfaces?.find(({ id }) => id === interfaceId) : interfaces?.length === 1 ? interfaces[0] : undefined);
const placeOf = ({ id, baseId, pages }: InterfaceSummary): InterfacePlace => interfacePlace(baseId, { interfaceId: id, pageId: pages[0]?.id ?? null });

/** Name of the open interface, and the way to the others of this base. For somebody who has only this one there is nowhere to go, so it is only its name. */
export function InterfaceSwitcher({ place }: { place: InterfacePlace }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const { data } = useInterfaces();
  const [isOutside, onlyHere] = [useIsOutside(), useOnlyBase()];
  const open = openOne(data, place);
  if (open && data?.length === 1 && onlyHere === place.baseId) return <p className={styles['switcher']}><InterfaceMark of={open} /><span>{open.name}</span></p>;
  const items: MenuItem[] = [
    ...(data ?? []).map((one): MenuItem => ({ label: one.name, icon: 'screen', onSelect: () => { goTo(placeOf(one)); } })),
    { label: isOutside ? t('Shared with you') : t('All workspaces'), icon: 'home', line: true, onSelect: () => { goTo({ page: 'home' }); } },
  ];
  return (
    <>
      <button type="button" className={styles['switcher']} aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(event) => { setAnchor(event.currentTarget); }}>
        {open && (open.picture || open.look?.logo) && <InterfaceMark of={open} />}<span>{open?.name ?? t('Interfaces')}</span><Icon name="down" size={12} />
      </button>
      {anchor && <Menu anchor={anchor} label={t('Open another interface')} items={items} onClose={() => { setAnchor(null); }} />}
    </>
  );
}
/** The pages of the open interface, below the way to its base for somebody who can open it. For others there is no name of a base. */
export function InterfaceTree({ place }: { place: InterfacePlace }) {
  const { data } = useInterfaces();
  const { data: workspaces } = useWorkspaces();
  const base = workspaces?.flatMap(({ bases }) => bases).find(({ id }) => id === place.baseId);
  const open = openOne(data, place);
  return (
    <div>
      {base && !base.onlyInterfaces && <Go to={basePlace(base.id)} className={styles['above']}><Icon name="left" size={12} /><span>{base.name}</span></Go>}
      {!open ? <Interfaces interfaces={data ?? []} /> : may(open, 'interface.edit') ? <Suspense fallback={<Pages inside={open} place={place} />}><PageTree inside={open} place={place} /></Suspense> : <Pages inside={open} place={place} />}
    </div>
  );
}
/** Nothing if the interface has its pages on top or nowhere. */
const Pages = ({ inside, place }: { inside: InterfaceSummary; place: InterfacePlace }) => inside.navigation !== 'top' && inside.navigation !== 'hidden' && (
  <ul className={styles['list']} aria-label={t('Pages of {interface}', { interface: inside.name })}>
    {inside.pages.map(({ id, name, type }) => (
      <li key={id}><Go to={interfacePlace(place.baseId, { interfaceId: inside.id, pageId: id })} className={styles['entry']} current={id === place.pageId}><Icon name={PAGE_ICONS[type]} /><span>{name}</span></Go></li>
    ))}
  </ul>
);
/** Interfaces of a base as entries of the sidebar. Whoever may change one can move it. */
export function Interfaces({ interfaces }: { interfaces: readonly InterfaceSummary[] }) {
  const move = async (id: Id<'interface'>, before: Id<'interface'> | null): Promise<void> => {
    const baseId = interfaces.find((one) => one.id === id)?.baseId;
    if (!baseId) return;
    await call('updateInterface', { params: { baseId, interfaceId: id }, body: { before } });
    await loadInterfaces();
  };
  const drag = useDragOrder(interfaces.map(({ id }) => id), (id, before) => { tell(move(id, before)); });
  return (
    <ul className={styles['list']} aria-label={t('Interfaces')}>
      {interfaces.map((one) => {
        const items = may(one, 'interface.edit') ? moveItems(interfaces, one.id, move) : [];
        return (
          <li key={one.id} className={own['row']} {...drag(one.id, items.length > 0)}>
            <Go to={placeOf(one)} className={styles['entry']}><InterfaceMark of={one} /><span>{one.name}</span></Go>
            {items.length > 0 && <span className={own['more']}><MenuButton label={t('More about the interface {name}', { name: one.name })} items={items} /></span>}
          </li>
        );
      })}
    </ul>
  );
}
