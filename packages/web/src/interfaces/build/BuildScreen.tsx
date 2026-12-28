import { t } from '@sharetable/shared';
import type { InterfaceSummary } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import type { InterfacePlace } from '../../state/place.ts';
import { loadBase, useBase } from '../../state/places.ts';
import { Builder } from './Builder.tsx';

const isClosed = (error: unknown): boolean => error instanceof ApiError && (error.code === 'notFound' || error.code === 'notAllowed');
/** One page while it is being built. Nobody who only reads downloads this. */
export default function BuildScreen({ place, pageId, inside }: { place: InterfacePlace; pageId: NonNullable<InterfacePlace['pageId']>; inside: InterfaceSummary }) {
  const { data: base, error } = useBase();
  const page = useLoad(`${inside.id} ${pageId}`, () => call('readPageDraft', { params: { baseId: place.baseId, interfaceId: inside.id, pageId } }));
  if (page.state === 'failed') return isClosed(page.error) ? <Empty title={t('Not found')}><p>{t('This page was deleted, or you can\'t build it.')}</p></Empty> : <Failed error={page.error}
    onRetry={page.reload} />;
  if (!base) {
    if (isClosed(error)) return <Empty title={t('You can\'t build here')}><p>{t('Building a page needs access to the tables behind it. Ask somebody who manages the access of this base.')}</p></Empty>;
    return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  }
  return page.data ? <Builder base={base} inside={inside} first={page.data} /> : <Loading />;
}
