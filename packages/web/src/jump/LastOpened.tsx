import { useMemo } from 'react';
import { t } from '@toastable/shared';
import type { SessionInfo, WorkspaceSummary } from '@toastable/shared';
import { call } from '../api/call.ts';
import { Icon } from '../parts/Icon.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { Go } from '../shell/Go.tsx';
import { signedInAs } from '../state/session.ts';
import { goalsOf } from './goals.ts';
import { openedLast } from './opened.ts';
import type { OpenedId } from './opened.ts';
import styles from './LastOpened.module.css';

/** One row. */
const MOST = 3;
/** On the start page: back to work with one click. Nothing at all for whoever hasn't opened anything yet. */
export function LastOpened({ workspaces }: { workspaces: readonly WorkspaceSummary[] }) {
  const info = signedInAs();
  const userId = info?.user.id;
  const last = useMemo(() => (userId ? openedLast(userId) : []), [userId]);
  return info && !info.viewingAs && last.length > 0 ? <Row info={info} last={last} workspaces={workspaces} /> : null;
}
function Row({ info, last, workspaces }: { info: SessionInfo; last: readonly OpenedId[]; workspaces: readonly WorkspaceSummary[] }) {
  const loaded = useLoad('destinations', () => call('listDestinations'));
  if (loaded.state !== 'ready') return loaded.state === 'loading' ? <div className={styles['waiting']} /> : null;
  const goals = goalsOf({ info, workspaces, destinations: loaded.data, base: null });
  const shown = last.flatMap((key) => goals.filter((goal) => goal.key === key)).slice(0, MOST);
  if (shown.length === 0) return null;
  return (
    <section className={styles['last']} aria-label={t('Opened last')}>
      <h2>{t('Opened last')}</h2>
      <ul>{shown.map((goal) => <li key={goal.key}><Go to={goal.to}><Icon name={goal.icon} /><span><b>{goal.name}</b>{goal.where && <small>{goal.where}</small>}</span></Go></li>)}</ul>
    </section>
  );
}
