import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { tell } from '../../parts/Toasts.tsx';
import { Go } from '../../shell/Go.tsx';
import { useDragOrder } from '../../shell/useDragOrder.ts';
import tree from '../../shell/BaseTree.module.css';
import styles from '../../shell/Sidebar.module.css';
import { basePlace } from '../../state/place.ts';
import type { Place } from '../../state/place.ts';
import { may } from '../../structure/rights.ts';
import { orderPlace, placeMenu } from './placeActions.ts';
import type { AskingPlace } from './placeActions.ts';

/** In the sidebar of a base, below its tables. */
export function PlacesList({ base, place, ask }: { base: BaseDescription; place: Extract<Place, { page: 'base' }>; ask: (asking: AskingPlace) => void }) {
  const all = base.extensions ?? [];
  const builds = may(base, 'schema.manage');
  const drag = useDragOrder(all.map(({ id }) => id), (id, before) => { tell(orderPlace(base.id, id, before)); });
  if (all.length === 0 && !builds) return null;
  return (
    <section className={styles['list']}>
      <h2>{t('Extensions')}</h2>
      <ul className={styles['list']} aria-label={t('Extensions')}>
        {all.map((one) => (
          <li key={one.id} className={tree['row']} {...drag(one.id, builds)}>
            <Go to={basePlace(base.id, { part: 'extension', extensionPlaceId: one.id })} className={styles['entry']} current={place.extensionPlaceId === one.id}>
              <Icon name={one.version === null ? 'warn' : 'code'} /><span>{one.name}</span></Go>
            {builds && <span className={tree['more']}><MenuButton label={t('More about {name}', { name: one.name })} items={placeMenu(base, one, ask)} /></span>}
          </li>
        ))}
        {builds && <li><button type="button" className={names(styles['entry'], tree['new'])} onClick={() => { ask({ kind: 'newExtensionPlace' }); }}><Icon name="plus" /><span>{t('Add an extension')}</span></button></li>}
      </ul>
    </section>
  );
}
