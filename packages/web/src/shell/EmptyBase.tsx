import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Empty } from '../parts/Loading.tsx';
import { Menu } from '../parts/Menu.tsx';
import { basePlace, goTo } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { newTableMenu } from '../structure/placeMenus.ts';
import { may } from '../structure/rights.ts';
import { askAbout } from './asked.ts';
import styles from './EmptyBase.module.css';

/** Instead of a table, where there is none that the person can see. */
export function EmptyBase({ base, place }: { base: BaseDescription; place: Extract<Place, { page: 'base' }> }) {
  const [anchor, setAnchor] = useState<Element | null>(null);
  const isGone = place.tableId !== null;
  useEffect(() => { if (isGone) goTo(basePlace(base.id), { replace: true }); }, [isGone, base.id]);
  if (!may(base, 'schema.manage')) return <div className={styles['page']}><Empty title={t('No tables')}><p>{t('There is no table in this base that you can see.')}</p></Empty></div>;
  const items = newTableMenu(base, askAbout(base));
  const [only, second] = items;
  return (
    <div className={styles['page']}>
      <Empty title={t('This base has no tables yet')}>
        <p>{t('A table holds records of one kind, for example projects or clients.')}</p>
        <Button look="main" icon="plus" aria-haspopup={second ? 'menu' : undefined} aria-expanded={second ? anchor !== null : undefined}
          onClick={({ currentTarget }) => { if (second) setAnchor(currentTarget); else only?.onSelect(); }}>{t('Make the first table')}</Button>
        {anchor && <Menu anchor={anchor} label={t('Make the first table')} items={items} onClose={() => { setAnchor(null); }} />}
      </Empty>
    </div>
  );
}
