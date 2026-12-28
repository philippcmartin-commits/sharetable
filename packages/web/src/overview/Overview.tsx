import { useEffect, useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { Id, OverviewAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { Select } from '../parts/Select.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { When } from '../parts/When.tsx';
import { goTo } from '../state/place.ts';
import type { Place } from '../state/place.ts';
import { Bases } from './Bases.tsx';
import { basesIn, only, spanText } from './figures.ts';
import { People } from './People.tsx';
import { Sums } from './Sums.tsx';
import { WholeServer } from './WholeServer.tsx';
import styles from './Overview.module.css';

/** While the server counts, its answer has gaps. Later only so that a page left open isn't of yesterday. */
const [SOON_MS, AGAIN_MS] = [1000, 60_000];

/** How much lies in the bases that somebody is responsible for, and what happens there. */
export default function Overview({ place }: { place: Extract<Place, { page: 'overview' }> }) {
  const { state, data, error, reload } = useOverview();
  if (state === 'failed') return <div className={styles['page']}><h1>{t('Overview')}</h1><Failed error={error} onRetry={reload} /></div>;
  if (!data) return <Loading what={t('Loading the overview')} />;
  const workspaces = only(data.workspaces, place.workspaceId);
  const bases = basesIn(workspaces);
  const incomplete = workspaces.filter((one) => one.incomplete > 0);
  const server = place.workspaceId === null ? data.server : undefined;
  return (
    <div className={styles['page']}>
      <header>
        <h1>{t('Overview')}</h1>
        {data.workspaces.length > 1 && <Select label={t('Workspace')} value={place.workspaceId ?? ''} onChange={(id) => { goTo({ page: 'overview', workspaceId: id === '' ? null : id as Id<'workspace'> }); }}
          options={[['', t('All workspaces')], ...data.workspaces.map(({ id, name }) => [id, name] as const)]} />}
        <Counted answer={data} />
      </header>
      {bases.length > 0 && <>
        <Sums bases={bases.map(({ base }) => base)} days={data.days} />
        <Bases bases={bases} hasWorkspaces={workspaces.length > 1} days={data.days} />
        <People bases={bases.map(({ base }) => base)} days={data.days} />
        <p className={styles['small']}>{spanText(data.days)} {t('“Data” is what stands in the cells. The database file is larger, because it holds the history and indexes too.')}</p>
      </>}
      {bases.length === 0 && !server && <Empty title={t('Nothing to show here')}><p>{t('Here are the bases that you manage and in which nothing is hidden from you.')}</p></Empty>}
      {incomplete.length > 0 && <ul className={styles['small']}>
        {incomplete.map((one) => <li key={one.id}>{tCount(one.incomplete, '{workspace}: {count} more base that you don’t see completely, so its numbers aren’t here.',
          '{workspace}: {count} more bases that you don’t see completely, so their numbers aren’t here.', { workspace: one.name })}</li>)}
      </ul>}
      {server && <WholeServer server={server} />}
    </div>
  );
}
function useOverview(): { state: 'loading' | 'ready' | 'failed'; data: OverviewAnswer | null; error: unknown; reload: () => void } {
  const loaded = useLoad<OverviewAnswer>('overview', () => call('readOverview'));
  const { data, reload } = loaded;
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!data) return undefined;
    const timer = setTimeout(() => { if (document.hidden) setTurn(turn + 1); else reload(); }, data.isCounting ? SOON_MS : AGAIN_MS);
    return () => { clearTimeout(timer); };
  }, [data, reload, turn]);
  return { state: loaded.state, data, error: loaded.state === 'failed' ? loaded.error : null, reload };
}
function Counted({ answer: { countedAt, isCounting } }: { answer: OverviewAnswer }) {
  // Said once when it begins and once when it is over, not with every answer in between.
  const isFirst = countedAt.content === null || countedAt.activity === null;
  return (
    <p className={styles['small']}>
      <span role="status">{isFirst && isCounting ? t('Still counting. Numbers appear as soon as they are known.') : ''}</span>
      {isFirst && !isCounting && t('Not everything could be counted. ShareTable tries again soon.')}
      {countedAt.content !== null && !isFirst && <Say text="Counted {when}" when={<When at={countedAt.content} />} />}
    </p>
  );
}
