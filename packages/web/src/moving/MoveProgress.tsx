import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, MoveState } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { giveFocusBack } from '../parts/focusBack.ts';
import { Icon } from '../parts/Icon.tsx';
import { Sure } from '../parts/Sure.tsx';
import { tell } from '../parts/Toasts.tsx';
import { Go } from '../shell/Go.tsx';
import { basePlace, usePlace } from '../state/place.ts';
import { packedFile, putAway, show, stopMove, useMoves, useStopping } from './moves.ts';
import { countText, isOver, LEFT_NOTHING, WILL_LEAVE_NOTHING, phaseText, problemText, titleOf } from './moveTexts.ts';
import styles from './MoveProgress.module.css';

/** How far a snapshot, a restore or an import is, and how it ended. `follow` has to know it before. Nothing if it was put away. */
export function MoveProgress({ id }: { id: Id<'move'> }) {
  const move = useMoves().find((one) => one.id === id);
  useEffect(() => show(id), [id]);
  return move ? <Card move={move} /> : null;
}
/** The same for everything of this person in a workspace. */
export function WorkspaceMoves({ workspaceId }: { workspaceId: Id<'workspace'> }) {
  const here = useMoves().filter((move) => move.workspaceId === workspaceId);
  return here.length === 0 ? null : <section className={styles['all']} aria-label={t('Under way')}>{here.map(({ id }) => <MoveProgress key={id} id={id} />)}</section>;
}

function Card({ move }: { move: MoveState }) {
  const { id, kind, status, done, total } = move;
  const [asks, setAsks] = useState(false);
  const isStopping = useStopping().has(id);
  const [over, count] = [isOver(move), countText(move)];
  const card = useRef<HTMLDivElement>(null);
  // The button that had the focus goes away when it ends.
  const was = useRef(over);
  useEffect(() => { if (over && !was.current) giveFocusBack(card.current); was.current = over; }, [over]);
  useEffect(() => () => { giveFocusBack(); }, []);
  // What is half there of a new base can be the work of an hour.
  const stop = (): void => { if (kind === 'snapshot' || status === 'waiting') tell(stopMove(id)); else setAsks(true); };
  return (
    <div ref={card} id={`move-${id}`} tabIndex={-1} role="group" aria-label={titleOf(move)} data-status={status} className={styles['card']}>
      <h3>{status === 'ready' && <Icon name="check" />}{status === 'failed' && <Icon name="warn" />}<span>{titleOf(move)}</span></h3>
      <div className={styles['now']}>
        <p role="status">{isStopping && !over ? t('Stopping') : stateText(move)}</p>
        {!over && count && <p className={styles['count']}>{count}</p>}
      </div>
      {status === 'running' && <progress aria-label={phaseText(move)} {...(total > 0 ? { max: total, value: Math.min(done, total) } : {})} />}
      {status === 'failed' && <p>{problemText(kind, move.problem).help}</p>}
      <div className={styles['actions']}>
        {status === 'ready' && <Result move={move} />}
        {over ? <Button onClick={() => { putAway(id); }}>{t('Close')}</Button> : <Button busy={isStopping} onClick={stop}>{t('Stop')}</Button>}
      </div>
      {asks && !over && <Sure title={t('Stop it?')} button={t('Stop')} onYes={() => stopMove(id)} onClose={() => { setAsks(false); }}
        text={t('{left} To have it, start again from the beginning.', { left: WILL_LEAVE_NOTHING[kind] })} />}
    </div>
  );
}
function stateText(move: MoveState): string {
  switch (move.status) {
    case 'ready': return t('Ready.');
    case 'failed': return problemText(move.kind, move.problem).why;
    // A server that is started again ends it too, and nobody can tell the two apart.
    case 'stopped': return t('It was stopped, or the server was started again. {left}', { left: LEFT_NOTHING[move.kind] });
    default: return phaseText(move);
  }
}
function Result({ move: { id, kind, baseId, tableId } }: { move: MoveState }) {
  const place = usePlace();
  if (!baseId) return null;
  if (kind === 'export') return <a href={packedFile(id)} download>{t('Download the ZIP file')}</a>;
  if (kind === 'table') return tableId && <Go to={basePlace(baseId, { tableId })}>{t('Open the table')}</Go>;
  if (kind !== 'snapshot') return <><Go to={basePlace(baseId)}>{t('Open the new base')}</Go><Go to={basePlace(baseId, { part: 'arrival' })}>{t('What came along')}</Go></>;
  const isThere = place.page === 'base' && place.baseId === baseId && place.part === 'snapshots';
  return isThere ? null : <Go to={basePlace(baseId, { part: 'snapshots' })}>{t('Show snapshots')}</Go>;
}
