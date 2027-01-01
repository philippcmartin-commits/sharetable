import { t } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { Button } from '../../../parts/Button.tsx';
import { usePageWay } from '../../way.ts';
import { useBuilding } from '../building.ts';
import styles from './ArrangedFields.module.css';
import { openThere } from './chosen.ts';

/** Above the fields of a record that opens on a page of its own. Its draft is another one, so they are arranged there, with the same record. */
export function OnAnotherPage({ pageId }: { pageId: Id<'page'> }) {
  const { pages } = useBuilding();
  const { spot: { recordId }, openPage } = usePageWay();
  const name = pages.find(({ id }) => id === pageId)?.name;
  if (name === undefined) return null;
  return (
    <div className={styles['elsewhere']}>
      <p>{t('Records open on the page “{name}” here. Its fields are arranged there.', { name })}</p>
      <Button onClick={() => { if (recordId) openThere(pageId, recordId); openPage(pageId); }}>{t('Arrange the fields')}</Button>
    </div>
  );
}
