import { lazy, Suspense } from 'react';
import type { PageView } from '@sharetable/shared';
import { Loading } from '../parts/Loading.tsx';
import notices from '../view/Notices.module.css';
import { RecordPage } from './detail/RecordPage.tsx';
import { Overview } from './Overview.tsx';
import { PageHead } from './PageHead.tsx';
import { ListPage } from './records/ListPage.tsx';
import { PageWayProvider } from './way.ts';
import type { PageWay, Picking } from './way.ts';

const Dashboard = lazy(() => import('./dashboard/Dashboard.tsx'));
const ExtensionPage = lazy(() => import('../extensions/ExtensionPage.tsx'));
const MemberForm = lazy(() => import('../forms/fill/MemberForm.tsx').then(({ MemberForm: Default }) => ({ default: Default })));

/**
 * A page of any type, for whoever reads it and for whoever builds it. It takes what it shows as it is given, asks only for records, and says through `way` where
 * somebody wants to go. `isDraft`: records come through the draft on the server, so save a change there first. `picking`: a click on a part of a dashboard chooses it.
 */
export function Page({ page, way, isDraft = false, picking }: { page: PageView; way: PageWay; isDraft?: boolean; picking?: Picking }) {
  // Problems of single parts stand where the part would be.
  const problems = isDraft ? [] : [...new Set(page.problems.filter(({ path }) => path[0] !== 'items' || page.config.type !== 'dashboard').map(({ message }) => message))];
  return (
    <PageWayProvider value={way}>
      {problems.length > 0 && <div className={notices['notice']}><p>{problems.join(' ')}</p></div>}
      <Content page={page} isDraft={isDraft} picking={picking} />
    </PageWayProvider>
  );
}
function Content({ page, isDraft, picking }: { page: PageView; isDraft: boolean; picking: Picking | undefined }) {
  const { config } = page;
  switch (config.type) {
    case 'list': return <ListPage page={page} config={config} isDraft={isDraft} />;
    case 'record': return <RecordPage page={page} config={config} isDraft={isDraft} />;
    case 'overview': return <Overview page={page} config={config} />;
    case 'dashboard': return <Suspense fallback={<Loading />}><Dashboard page={page} config={config} isDraft={isDraft} picking={picking} /></Suspense>;
    case 'extension': return <Suspense fallback={<Loading />}><ExtensionPage page={page} config={config} isDraft={isDraft} /></Suspense>;
    // It loads itself, and what somebody has begun to fill in is still there afterwards. The form has a title of its own.
    case 'form': {
      const version = 'revision' in page ? String(page.revision) : JSON.stringify(config);
      return <><PageHead name={page.name} description={config.description} isTitle={false} /><Suspense fallback={<Loading />}><MemberForm key={version} baseId={page.baseId} formId={page.id} isDraft={isDraft} /></Suspense></>;
    }
  }
}
