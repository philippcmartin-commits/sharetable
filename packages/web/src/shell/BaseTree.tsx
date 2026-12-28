import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, ViewConfig, ViewDescription } from '@sharetable/shared';
import { PlacesList } from '../extensions/inBase/PlacesList.tsx';
import { names } from '../look/names.ts';
import { Icon } from '../parts/Icon.tsx';
import type { IconName } from '../parts/Icon.tsx';
import { Menu, MenuButton } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { askPage } from '../interfaces/askPage.ts';
import { useInterfaces } from '../state/interfaces.ts';
import { basePlace } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { tell } from '../parts/Toasts.tsx';
import { movePlace } from '../structure/actions.ts';
import { newTableMenu, tableMenu, viewMenu } from '../structure/placeMenus.ts';
import { LOCKED, may, mayChangeView, mayOpenScriptsMenu, mayUseSnapshots } from '../structure/rights.ts';
import { SignAt } from '../syncs/SignAt.tsx';
import { tableSign } from '../syncs/signs.ts';
import { askAbout } from './asked.ts';
import { Go } from './Go.tsx';
import { Interfaces } from './InterfaceTree.tsx';
import { useDragOrder } from './useDragOrder.ts';
import own from './BaseTree.module.css';
import styles from './Sidebar.module.css';

const VIEW_ICONS: Record<ViewConfig['type'], IconName> = { grid: 'grid', kanban: 'kanban', calendar: 'calendar', gallery: 'gallery', timeline: 'timeline', form: 'form' };

/** The tables of the base, with the views of the open one below it. */
export function BaseTree({ base, place }: { base: BaseDescription; place: Extract<Place, { page: 'base' }> }) {
  const ask = askAbout(base);
  const { data: interfaces } = useInterfaces();
  const openTable = place.part === 'tables' ? base.tables.find((table) => table.id === place.tableId) ?? base.tables[0] : undefined;
  const dragTable = useDragOrder(base.tables.map(({ id }) => id), (id, before) => { tell(movePlace(base.id, id, before)); });
  const dragView = useDragOrder((openTable?.views ?? []).map(({ id }) => id), (id, before) => { tell(movePlace(base.id, id, before)); });
  const at = (part: 'automations' | 'trash' | 'access' | 'api' | 'snapshots' | 'syncs') => ({ to: basePlace(base.id, { part }), current: place.part === part, className: styles['entry'] });
  return (
    <>
      <div className={own['places']}>
        <ul className={styles['list']} aria-label={t('Tables')}>
          {base.tables.map((table) => {
            const isOpen = table === openTable;
            return (
              <li key={table.id}>
                <div className={own['row']} {...dragTable(table.id, may(base, 'schema.manage'))}>
                  <Go to={basePlace(base.id, { tableId: table.id })} className={styles['entry']} current={isOpen}><Icon name="table" /><span>{table.name}</span><SignAt sign={tableSign(table)} /></Go>
                  <span className={own['more']}><MenuButton label={t('More about the table {name}', { name: table.name })} items={tableMenu(base, table, ask)} /></span>
                </div>
                {isOpen && (
                  <ul className={styles['views']} aria-label={t('Views of {table}', { table: table.name })}>
                    {table.views.map((view) => (
                      <li key={view.id} className={own['row']} {...dragView(view.id, mayChangeView(table, view))}>
                        <Go to={basePlace(base.id, { tableId: table.id, viewId: view.id })} className={styles['entry']} current={view.id === (place.viewId ?? table.views[0]?.id)}>
                          <Icon name={view.config ? VIEW_ICONS[view.config.type] : 'warn'} /><span>{view.name}</span><Signs view={view} />
                        </Go>
                        <span className={own['more']}>
                          <MenuButton label={t('More about the view {name}', { name: view.name })} items={viewMenu(base, table, view, ask)} head={view.locked && <p className={own['head']}>{lockedText(view)}</p>} />
                        </span>
                      </li>
                    ))}
                    {(may(table, 'view.manage') || may(table, 'view.personal')) && (
                      <li><button type="button" className={names(styles['entry'], own['new'])} onClick={() => { ask({ kind: 'newView', table }); }}><Icon
                        name="plus" /><span>{t('New view')}</span></button></li>
                    )}
                  </ul>
                )}
              </li>
            );
          })}
          {may(base, 'schema.manage') && <li><NewTable items={newTableMenu(base, ask)} /></li>}
        </ul>
        <PlacesList base={base} place={place} ask={ask} />
        {interfaces && (interfaces.length > 0 || may(base, 'interface.edit')) && (
          <section className={styles['list']}>
            <h2>{t('Interfaces')}</h2>
            <Interfaces interfaces={interfaces} />
            {may(base, 'interface.edit') && <button type="button" className={names(styles['entry'], own['new'])} onClick={() => { askPage({ kind: 'newInterface', baseId: base.id });
              }}><Icon name="plus" /><span>{t('New interface')}</span></button>}
          </section>
        )}
      </div>
      <ul className={styles['list']} aria-label={t('This base')}>
        {(may(base, 'automation.edit') || mayOpenScriptsMenu(base)) && <li><Go {...at('automations')}><Icon name="bolt" /><span>{t('Automations')}</span></Go></li>}
        {base.permissions.includes('access.manage') && <li><Go {...at('access')}><Icon name="shield" /><span>{t('Access')}</span></Go></li>}
        {may(base, 'access.manage') && <li><Go {...at('syncs')}><Icon name="repeat" /><span>{t('Syncs')}</span></Go></li>}
        <li><Go {...at('api')}><Icon name="code" /><span>{t('API')}</span></Go></li>
        {mayUseSnapshots(base) && <li><Go {...at('snapshots')}><Icon name="history" /><span>{t('Snapshots')}</span></Go></li>}
        <li><Go {...at('trash')}><Icon name="trash" /><span>{t('Trash')}</span></Go></li>
      </ul>
    </>
  );
}
const lockedText = ({ personal }: ViewDescription): string => (personal ? LOCKED.personal : LOCKED.shared);
const Signs = ({ view }: { view: ViewDescription }) => (
  <>
    {view.locked && <i title={lockedText(view)}><Icon name="lock" size={12} /><b className="unseen">{t(', locked')}</b></i>}
    {view.personal && <i title={t('Only you see this view')}><Icon name="person" size={12} /><b className="unseen">{t(', only you see it')}</b></i>}
  </>
);
/** Asks what the table begins with, if there is more than one way. */
function NewTable({ items }: { items: MenuItem[] }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const [only, second] = items;
  return (
    <>
      <button type="button" className={names(styles['entry'], own['new'])} aria-haspopup={second ? 'menu' : undefined} aria-expanded={second ? anchor !== null : undefined}
        onClick={(event) => { if (second) setAnchor(event.currentTarget); else only?.onSelect(); }}><Icon name="plus" /><span>{t('New table')}</span></button>
      {anchor && <Menu anchor={anchor} label={t('New table')} items={items} onClose={() => { setAnchor(null); }} />}
    </>
  );
}
