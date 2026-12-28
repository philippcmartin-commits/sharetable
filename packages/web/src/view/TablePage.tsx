import { lazy, Suspense, useEffect } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { Button } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { basePlace, goTo } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { loadBase, useBase } from '../state/places.ts';
import { ViewScreen } from './ViewScreen.tsx';
import styles from './Notices.module.css';

const FormScreen = lazy(() => import('../forms/build/FormScreen.tsx'));

/** The table and view of the address, or the first ones. */
export function TablePage({ place }: { place: Extract<Place, { page: 'base' }> }) {
  const { data: base, error } = useBase();
  if (!base) return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  return (
    <>
      {error !== null && <div role="alert" className={styles['notice']}><p>{t('Fields and views may be from before. The newest could not be fetched: {why}', { why: messageOf(error) })}</p>
        <Button look="quiet" onClick={() => { void loadBase(); }}>{t('Try again')}</Button></div>}
      <Chosen base={base} place={place} />
    </>
  );
}
function Chosen({ base, place }: { base: BaseDescription; place: Extract<Place, { page: 'base' }> }) {
  const table = base.tables.find(({ id }) => id === place.tableId) ?? base.tables[0];
  const view = table?.views.find(({ id }) => id === place.viewId) ?? table?.views[0];
  const isGone = (place.tableId !== null && place.tableId !== table?.id) || (place.viewId !== null && place.viewId !== view?.id);
  useEffect(() => { if (isGone) goTo(basePlace(base.id, table ? { tableId: table.id } : {}), { replace: true }); }, [isGone, base.id, table]);
  if (!table) return <Empty title={t('No tables')}><p>{base.permissions.includes('schema.manage') ? t('Create one in the sidebar.') : t('There is no table in this base that you can see.')}</p></Empty>;
  if (!view) return <Empty title={table.name}><p>{t('This table has no view that you can use.')}</p></Empty>;
  if (view.state === 'blocked') return <Empty title={view.name}><p>{t('This view uses a field that you can\'t see. Whoever manages the table can allow it.')}</p></Empty>;
  if (!view.config) return <Empty title={view.name}><p>{t('The settings of this view can\'t be read any more. Delete it and make a new one.')}</p></Empty>;
  if (view.config.type === 'form') {
    return <Suspense fallback={<Loading />}><FormScreen key={`${table.id} ${view.id}`} base={base} table={table} view={view} saved={view.config} /></Suspense>;
  }
  return <ViewScreen key={`${table.id} ${view.id}`} base={base} table={table} view={view} saved={view.config} recordId={place.recordId} />;
}
