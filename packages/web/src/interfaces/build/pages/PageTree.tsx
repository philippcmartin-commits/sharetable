import { t } from '@toastable/shared';
import type { InterfaceSummary, PageSummary } from '@toastable/shared';
import { names } from '../../../look/names.ts';
import { Icon } from '../../../parts/Icon.tsx';
import { MenuButton } from '../../../parts/Menu.tsx';
import { tell } from '../../../parts/Toasts.tsx';
import own from '../../../shell/BaseTree.module.css';
import { Go } from '../../../shell/Go.tsx';
import styles from '../../../shell/Sidebar.module.css';
import { useDragOrder } from '../../../shell/useDragOrder.ts';
import { interfacePlace } from '../../../state/place.ts';
import type { InterfacePlace } from '../../../state/place.ts';
import { askPage } from '../../askPage.ts';
import { PAGE_ICONS } from '../../pageIcons.ts';
import { mayShare } from '../../share/rights.ts';
import { movePage } from './pageActions.ts';
import { pageMenu } from './pageMenu.ts';

const SIGNS = { none: t('Not published'), changed: t('Changes not published') } as const;
/** Behind the name, for screen readers. */
const SPOKEN_SIGNS = { none: t('not published'), changed: t('changes not published') } as const;
const signOf = ({ building }: PageSummary): keyof typeof SIGNS | null => (!building?.isPublished ? 'none' : building.hasChanges ? 'changed' : null);
/** The pages of an interface for whoever builds it: order, menus, and which ones readers don't have yet. */
export default function PageTree({ inside, place }: { inside: InterfaceSummary; place: InterfacePlace }) {
  const { baseId } = place;
  const drag = useDragOrder(inside.pages.map(({ id }) => id), (id, before) => { tell(movePage(baseId, inside.id, id, before)); });
  const ask = (kind: 'newPage' | 'about' | 'look' | 'share' | 'lookAs') => () => { askPage({ kind, baseId, inside }); };
  const entry = names(styles['entry'], own['new']);
  return (
    <div className={own['places']}>
      <ul className={styles['list']} aria-label={t('Pages of {name}', { name: inside.name })}>
        {inside.pages.map((page) => {
          const sign = signOf(page);
          const isPublished = page.building?.isPublished === true;
          return (
            <li key={page.id} className={own['row']} {...drag(page.id, true)}>
              <Go to={interfacePlace(baseId, { interfaceId: inside.id, pageId: page.id, isBuilding: place.isBuilding || !isPublished })} className={styles['entry']} current={page.id === place.pageId}>
                <Icon name={PAGE_ICONS[page.type]} /><span>{page.name}</span>
                {sign && <i title={SIGNS[sign]}><Icon name={sign === 'none' ? 'eyeOff' : 'pencil'} size={12} /><b className="unseen">, {SPOKEN_SIGNS[sign]}</b></i>}
              </Go>
              <span className={own['more']}><MenuButton label={t('More about the page {name}', { name: page.name })} items={pageMenu(baseId, inside, page, { isPublished })} /></span>
            </li>
          );
        })}
        <li><button type="button" className={entry} onClick={ask('newPage')}><Icon name="plus" /><span>{t('New page')}</span></button></li>
      </ul>
      <ul className={styles['list']} aria-label={t('This interface')}>
        {mayShare(inside) && <li><button type="button" className={styles['entry']} onClick={ask('share')}><Icon name="people" /><span>{t('Share')}</span></button></li>}
        <li><button type="button" className={styles['entry']} onClick={ask('lookAs')}><Icon name="eye" /><span>{t('Look at it as somebody')}</span></button></li>
        <li><button type="button" className={styles['entry']} onClick={ask('about')}><Icon name="gear" /><span>{t('Name, picture and description')}</span></button></li>
        <li><button type="button" className={styles['entry']} onClick={ask('look')}><Icon name="palette" /><span>{t('Look and navigation')}</span></button></li>
      </ul>
    </div>
  );
}
