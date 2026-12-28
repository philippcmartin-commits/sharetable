import { t } from '@sharetable/shared';
import type { PageConfig, PageView } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import { RichText } from '../parts/RichText.tsx';
import { PageHead } from './PageHead.tsx';
import { PAGE_ICONS } from './pageIcons.ts';
import { PageLink } from './PageLink.tsx';
import { usePageWay } from './way.ts';
import styles from './Overview.module.css';

/** The first page of many interfaces: what it is for, and where to go. */
export function Overview({ page, config }: { page: PageView; config: Extract<PageConfig, { type: 'overview' }> }) {
  const { pages } = usePageWay();
  // Pages that aren't published, or not for this person, have no tile.
  const tiles = config.pageIds.flatMap((id) => pages.find((one) => one.id === id) ?? []);
  return (
    <>
      <PageHead name={page.name} description={config.description} />
      <div className={styles['overview']}>
        {config.text.trim() !== '' && <div className={styles['text']}><RichText text={config.text} /></div>}
        {tiles.length > 0 && <ul aria-label={t('Pages')}>{tiles.map(({ id, name, type }) => <li key={id}><PageLink pageId={id}><Icon name={PAGE_ICONS[type]} /><span>{name}</span></PageLink></li>)}</ul>}
        {config.text.trim() === '' && tiles.length === 0 && <p className={styles['nothing']}>{t('There is nothing on this page yet.')}</p>}
      </div>
    </>
  );
}
