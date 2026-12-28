import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, SnapshotSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { giveFocusBack } from '../../parts/focusBack.ts';
import { FormError } from '../../parts/FormError.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useSubmit } from '../../parts/useSubmit.ts';
import { useBase } from '../../state/places.ts';
import { mayUseSnapshots, useMayMakeBase } from '../../structure/rights.ts';
import { WholeBase } from '../WholeBase.tsx';
import { WorkspaceMoves } from '../MoveProgress.tsx';
import { findMoves, follow, useMoves } from '../moves.ts';
import { isOver } from '../moveTexts.ts';
import { SnapshotList } from './SnapshotList.tsx';
import { suggestedName } from './snapshotTexts.ts';
import styles from './Snapshots.module.css';

/** Earlier states of the open base. */
export default function Snapshots() {
  const base = useBase().data;
  return <WholeBase title={t('Snapshots')}>{base && mayUseSnapshots(base) && <Page key={base.id} base={base} />}</WholeBase>;
}

function Page({ base }: { base: BaseDescription }) {
  const { id: baseId, workspaceId } = base;
  const loaded = useLoad<SnapshotSummary[]>(baseId, () => call('listSnapshots', { params: { baseId } }).then(({ snapshots }) => snapshots));
  const mine = useMoves().filter((move) => move.kind === 'snapshot' && move.baseId === baseId);
  const ready = mine.filter(({ status }) => status === 'ready').map(({ id }) => id).join();
  const { reload } = loaded;
  const before = useRef(ready);
  // The row that had the focus can be gone.
  useEffect(() => { giveFocusBack(); }, [loaded.data]);
  useEffect(() => { if (ready !== before.current) { before.current = ready; reload(); } }, [ready, reload]);
  // What doesn't come this time is found the next time.
  useEffect(() => { findMoves(workspaceId).catch(() => {}); }, [workspaceId]);
  const mayMake = useMayMakeBase(workspaceId);
  return (
    <>
      <p className={styles['note']}>{t('A snapshot keeps this base as it is now: tables, records, views, automations, scripts and interfaces. Restoring one makes a new base next to this one, so nothing here is ever overwritten.')}</p>
      <Take base={base} isTaking={mine.some((move) => !isOver(move))} />
      <WorkspaceMoves workspaceId={workspaceId} />
      {loaded.state === 'loading' && <Loading what={t('Loading the snapshots')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={reload} />}
      {loaded.state === 'ready' && <SnapshotList base={base} snapshots={loaded.data} mayMake={mayMake} onDeleted={reload} />}
    </>
  );
}

function Take({ base, isTaking }: { base: BaseDescription; isTaking: boolean }) {
  const [suggested, setSuggested] = useState(() => suggestedName(new Date()));
  const [name, setName] = useState(suggested);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    // Whoever left the name as it was wants the time of the click.
    const called = name === suggested ? suggestedName(new Date()) : name.trim();
    follow(await call('takeSnapshot', { params: { baseId: base.id }, body: { name: called } }));
    const next = suggestedName(new Date());
    setSuggested(next);
    setName(next);
  });
  return (
    <form className={styles['take']} aria-label={t('New snapshot')} noValidate onSubmit={(event) => { event.preventDefault(); if (name.trim() && !isTaking) submit(); }}>
      <TextField label={t('Name')} value={name} onChange={setName} required maxLength={255} autoComplete="off" error={errorAt('name')} />
      <Button look="main" type="submit" busy={busy || isTaking} disabled={!name.trim()}>{t('Take a snapshot')}</Button>
      <FormError>{error}</FormError>
    </form>
  );
}
