import { lazy, Suspense } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { ChartGroup, DashboardItem, PageView, TableDescription } from '@sharetable/shared';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { RichText } from '../../parts/RichText.tsx';
import { groupFilter, openField } from './groupFilter.ts';
import { ItemList } from './ItemList.tsx';
import { ownFilterText } from '../ownFilter.ts';
import { PLAIN, tableOnPage } from '../records/pageRecords.ts';
import { usePageWay } from '../way.ts';
import type { Picking } from '../way.ts';
import { useItemAnswer } from './useItemAnswer.ts';
import styles from './ItemView.module.css';

const Drawing = lazy(() => import('./drawing/Drawing.tsx'));

const KINDS: Readonly<Record<DashboardItem['kind'], string>> = { number: t('Number'), chart: t('Chart'), list: t('List'), text: t('Text') };
interface Props {
  page: PageView; item: DashboardItem; /** Its place on the dashboard. */ index: number; isDraft: boolean;
  /** Where the window of a record belongs: over the whole dashboard. */ host: HTMLElement | null; picking?: Picking | undefined; isLast?: boolean;
}
/** One part of a dashboard: its frame with the title, and in it whatever it shows, or why it shows nothing. */
export function ItemView({ page, item, index, isDraft, host, picking, isLast = false }: Props) {
  const isPicked = picking?.picked === index;
  const problem = page.problems.find(({ path }) => path[0] === 'items' && path[1] === index);
  const title = item.title.trim();
  // Half of the columns on a tablet, and all of them on a phone.
  const width = { '--wide': item.width, '--half': item.width <= 6 ? 6 : 12 } as CSSProperties;
  return (
    <section className={styles['item']} style={width} data-kind={item.kind} data-height={item.height} data-picked={isPicked || undefined} aria-label={title || KINDS[item.kind]}
      data-drop={picking?.drop === index ? 'before' : isLast && picking?.drop === index + 1 ? 'behind' : undefined}
      onClickCapture={picking && ((event) => { if ((event.target as Element).closest('[data-tools]')) return; event.preventDefault(); event.stopPropagation(); picking.onPick(index); })}>
      {picking ? <h2><button type="button" aria-pressed={isPicked}>{title || KINDS[item.kind]}</button></h2> : title !== '' && <h2>{title}</h2>}
      {picking?.tools?.(index)}
      <div className={styles['inside']}>
        {problem ? <p className={styles['problem']}>{problem.message}</p> : <Inside page={page} item={item} index={index} isDraft={isDraft} host={host} canOpen={!picking} />}
      </div>
    </section>
  );
}
function Inside({ page, item, index, isDraft, host, canOpen }: Omit<Props, 'picking'> & { canOpen: boolean }): ReactNode {
  if (item.kind === 'text') return <div className={styles['text']}><RichText text={item.text} /></div>;
  const part = page.parts.find((one) => one.item === index);
  if (!part) return <p className={styles['problem']}>{t('There is nothing here that you can see.')}</p>;
  if (item.kind === 'list') return <ItemList page={page} item={item} index={index} isDraft={isDraft} host={host} />;
  return <Measured page={page} item={item} index={index} isDraft={isDraft} table={part.table} canOpen={canOpen} />;
}
function Measured({ page, item, index, isDraft, table, canOpen }: Pick<Props, 'page' | 'index' | 'isDraft'> & { item: Extract<DashboardItem, { kind: 'number' | 'chart' }>; table: TableDescription; canOpen: boolean }) {
  const { answer, error, reload } = useItemAnswer(page, index, isDraft);
  const { go } = usePageWay();
  if (error !== null) return <Failed error={error} onRetry={reload} />;
  if (!answer) return <Loading />;
  const field = canOpen && item.kind === 'chart' ? openField(item, table.fields) : null;
  const open = (group: ChartGroup): void => {
    const behind = tableOnPage({ page, isDraft, item: index, name: item.title, source: item.source, looks: PLAIN });
    const conditions = field && item.kind === 'chart' && behind ? groupFilter(group, field, item.interval, behind.base) : null;
    if (conditions) go({ item: index, recordId: null, filter: ownFilterText(conditions) });
  };
  return <Suspense fallback={<Loading />}><Drawing item={item} answer={answer} table={table} timeZone={page.timeZone} {...(field ? { onGroup: open } : {})} /></Suspense>;
}
