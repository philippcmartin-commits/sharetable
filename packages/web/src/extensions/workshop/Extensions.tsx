import { lazy, Suspense } from 'react';
import { t } from '@sharetable/shared';
import type { WorkspaceSummary } from '@sharetable/shared';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import type { Place } from '../../state/place.ts';
import { loadWorkspaces, useWorkspaces } from '../../state/places.ts';
import { signedInAs } from '../../state/session.ts';
import { ToAdd } from './ToAdd.tsx';
import { Written } from './Written.tsx';

const Editor = lazy(() => import('./editor/Editor.tsx'));
/** Only decides what is offered. The server checks each request. */
const mayWrite = ({ permissions }: WorkspaceSummary): boolean => permissions.includes('extension.edit') && !signedInAs()?.viewingAs;

/** The extensions of a workspace: a list, and one of them in the editor. */
export default function Extensions({ place }: { place: Extract<Place, { page: 'extensions' }> }) {
  const { data, error } = useWorkspaces();
  if (!data) return error ? <Failed error={error} onRetry={() => { void loadWorkspaces(); }} /> : <Loading />;
  const workspace = data.find(({ id }) => id === place.workspaceId);
  if (!workspace) return <Empty title={t('There is nothing here')}><p>{t('This workspace doesn\'t exist, or you can\'t open it.')}</p></Empty>;
  if (!mayWrite(workspace)) return <ToAdd workspace={workspace} />;
  if (place.extensionId) return <Suspense fallback={<Loading />}><Editor key={place.extensionId} workspace={workspace} extensionId={place.extensionId} /></Suspense>;
  return <Written workspace={workspace} />;
}
