import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { Id, MoveState, WorkspaceSummary } from '@sharetable/shared';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { WorkspaceMoves } from '../moving/MoveProgress.tsx';
import { findMoves, follow } from '../moving/moves.ts';
import { Go } from '../shell/Go.tsx';
import { goTo, MOVE_SOURCES } from '../state/place.ts';
import type { MovingInPlace, MoveSource } from '../state/place.ts';
import { loadWorkspaces, useWorkspaces } from '../state/places.ts';
import { signedInAs } from '../state/session.ts';
import { AirtableWay } from './airtable/AirtableWay.tsx';
import { BaserowWay } from './baserow/BaserowWay.tsx';
import { CsvWay } from './files/CsvWay.tsx';
import { ParcelWay } from './files/ParcelWay.tsx';
import { SOURCES } from './sources.ts';
import { Started } from './Started.tsx';
import styles from './MovingIn.module.css';

/** What every way gets. It stays when somebody looks at another one, so nothing has to be entered twice. */
export interface WayProps { workspaceId: Id<'workspace'>; isShown: boolean; onBack: () => void; onStarted: (move: MoveState) => void }
const WAYS: Record<MoveSource, (props: WayProps) => ReactNode> = { airtable: AirtableWay, baserow: BaserowWay, csv: CsvWay, zip: ParcelWay };

/** Making a new base of one from somewhere else. */
export default function MovingIn({ place }: { place: MovingInPlace }) {
  const { data, error } = useWorkspaces();
  if (!data) return error ? <Failed error={error} onRetry={() => { void loadWorkspaces(); }} /> : <Loading />;
  const workspace = data.find(({ id }) => id === place.workspaceId);
  // The same for a workspace that isn't there. The server refuses it as well.
  if (!workspace?.permissions.includes('base.manage') || signedInAs()?.viewingAs) {
    return <Empty title={t('No base can be moved here')}><p>{t('This workspace doesn’t exist, or your role in it doesn’t let you make bases. Whoever manages access here can change that.')}</p></Empty>;
  }
  return <Page key={workspace.id} workspace={workspace} from={place.from} />;
}

function Page({ workspace: { id: workspaceId, name }, from }: { workspace: WorkspaceSummary; from: MoveSource | null }) {
  const [visited, setVisited] = useState<ReadonlySet<MoveSource>>(new Set());
  const [started, setStarted] = useState<{ move: MoveState; from: MoveSource } | null>(null);
  if (from && !started && !visited.has(from)) setVisited(new Set([...visited, from]));
  const heading = useRef<HTMLHeadingElement>(null);
  const was = useRef(from);
  useEffect(() => { if (from === null && was.current !== null) heading.current?.focus(); was.current = from; }, [from]);
  // What doesn't come this time is found the next time.
  useEffect(() => { findMoves(workspaceId).catch(() => {}); }, [workspaceId]);
  const choices = (): void => { goTo({ page: 'movingIn', workspaceId, from: null }); };
  const begin = (source: MoveSource) => (move: MoveState): void => {
    follow(move);
    // Everything that was entered goes away with the ways, tokens and passwords too.
    setVisited(new Set());
    setStarted({ move, from: source });
  };
  const again = (): void => { choices(); setStarted(null); };
  return (
    <div className={styles['page']}>
      <header className={styles['header']}>
        <h1 ref={heading} tabIndex={-1}>{t('Move a base here')}</h1>
        <p>{t('It becomes a new base in “{workspace}”. Nothing that is there already is changed.', { workspace: name })}</p>
      </header>
      {started && <Started move={started.move} from={started.from} onAgain={again} />}
      {!started && from === null && <Choices workspaceId={workspaceId} />}
      {!started && [...visited].map((source) => {
        const Way = WAYS[source];
        return <div key={source} hidden={source !== from}><Way workspaceId={workspaceId} isShown={source === from} onBack={choices} onStarted={begin(source)} /></div>;
      })}
    </div>
  );
}
function Choices({ workspaceId }: { workspaceId: Id<'workspace'> }) {
  return (
    <>
      <p>{t('Where does it come from? Before anything happens you see what comes along and what doesn’t.')}</p>
      <ul className={styles['sources']} aria-label={t('Where it comes from')}>
        {MOVE_SOURCES.map((from) => (
          <li key={from}><Go to={{ page: 'movingIn', workspaceId, from }}><h2>{SOURCES[from].title}</h2><p>{SOURCES[from].text}</p></Go></li>
        ))}
      </ul>
      <WorkspaceMoves workspaceId={workspaceId} />
    </>
  );
}
