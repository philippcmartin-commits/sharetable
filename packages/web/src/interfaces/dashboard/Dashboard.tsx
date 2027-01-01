import { useState } from 'react';
import { t } from '@toastable/shared';
import type { PageConfig, PageView } from '@toastable/shared';
import { Empty } from '../../parts/Loading.tsx';
import { PageHead } from '../PageHead.tsx';
import pages from '../Pages.module.css';
import { usePageWay } from '../way.ts';
import type { Picking } from '../way.ts';
import { Behind } from './Behind.tsx';
import { ItemView } from './ItemView.tsx';
import styles from './Dashboard.module.css';

/** Numbers, charts, lists and texts on twelve columns, below each other on a phone. */
export default function Dashboard({ page, config, isDraft, picking }: { page: PageView; config: Extract<PageConfig, { type: 'dashboard' }>; isDraft: boolean; picking?: Picking | undefined }) {
  const { spot } = usePageWay();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const chart = spot.item === null ? undefined : config.items[spot.item];
  const isBehind = spot.item !== null && chart?.kind === 'chart' && (spot.filter !== null || spot.recordId !== null);
  return (
    <>
      <PageHead name={page.name} description={isBehind ? '' : config.description} />
      {isBehind && spot.item !== null ? <Behind page={page} chart={chart} index={spot.item} isDraft={isDraft} /> : (
        <div className={pages['screen']}>
          <div className={styles['scroll']} data-blank={(picking && config.items.length === 0) || undefined}>
            {config.items.length === 0 && (picking ? picking.blank : <Empty title={t('Nothing here yet')}><p>{t('This dashboard is still empty.')}</p></Empty>)}
            {(picking || config.items.length > 0) && (
              <div ref={picking?.grid} className={styles['grid']}>
                {config.items.map((item, index) => <ItemView key={`${index} ${item.kind}`} page={page} item={item} index={index} isDraft={isDraft} host={host} picking={picking} />)}
                {picking?.placeholder}
              </div>
            )}
          </div>
          <div ref={setHost} className={styles['host']} />
        </div>
      )}
    </>
  );
}
