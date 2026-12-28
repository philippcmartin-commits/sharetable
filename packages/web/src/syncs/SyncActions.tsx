import { lazy, Suspense, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, SyncPlace, SyncView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { loadBase } from '../state/places.ts';
import { Missing } from './Missing.tsx';
import { helpsToTakeOver } from './pauses.ts';
import { TakeOver } from './TakeOver.tsx';
import styles from './Syncs.module.css';

const ChangeSync = lazy(() => import('./making/ChangeSync.tsx'));
const END = [
  t('The copy stays with all its records, as an ordinary table. Nothing comes from the source any more, and nothing goes back.'),
  t('Links from other copies to this one become ordinary links. To have a sync again you have to make a new one, with a new table.'),
].join('\n');

/** What can be done about a sync. Everybody who manages access on one of its sides may stop it, but only somebody with all rights may let it work. */
export function SyncActions({ base, sync, all, onChanged }: { base: BaseDescription; sync: SyncView; all: readonly SyncView[]; onChanged: () => void }) {
  const { id, state, source, copy, missing, isMine } = sync;
  const [asks, setAsks] = useState<'change' | 'takeOver' | 'end' | null>(null);
  const params = { baseId: base.id, syncId: id };
  // The description of the open base says of a table whether its sync rests.
  const done = (): void => { onChanged(); void loadBase(); };
  const pausing = useSubmit(async () => { await call('pauseSync', { params }); done(); });
  const resuming = useSubmit(async () => { await call('resumeSync', { params }); done(); });
  const comparing = useSubmit(async () => { await call('compareSync', { params }); say(t('All records are being compared.')); done(); });
  const close = (): void => { setAsks(null); };
  const [isPaused, isAble] = [state === 'paused', missing.length === 0];
  const takesOver = helpsToTakeOver(sync);
  const places: { source: SyncPlace; copy: SyncPlace } | null = source && copy ? { source, copy } : null;
  return (
    <>
      <div className={styles['actions']}>
        {isPaused && sync.reason === 'conditions' && <Button look="main" disabled={!isAble || !places} onClick={() => { setAsks('change'); }}>{t('Choose new conditions')}</Button>}
        {isPaused && sync.reason !== 'conditions' && !takesOver && <Button look="main" busy={resuming.busy} disabled={!isAble} onClick={resuming.submit}>{t('Let it go on')}</Button>}
        {!isMine && <Button look={takesOver ? 'main' : 'plain'} disabled={!isAble || !places} onClick={() => { setAsks('takeOver'); }}>{t('Take over')}</Button>}
        {sync.reason !== 'conditions' && <Button disabled={!isAble || !places} onClick={() => { setAsks('change'); }}>{t('Change')}</Button>}
        {!isPaused && <Button busy={pausing.busy} onClick={pausing.submit}>{t('Pause|verb')}</Button>}
        {!isPaused && <Button busy={comparing.busy || sync.progress !== null} onClick={comparing.submit}>{t('Compare all now')}</Button>}
        <Button onClick={() => { setAsks('end'); }}>{t('End|verb')}</Button>
      </div>
      <FormError>{pausing.error ?? resuming.error ?? comparing.error}</FormError>
      <Missing title={t('You can pause and end this sync. To change it, to let it go on or to take it over you also need these rights:')} missing={missing} />
      {asks === 'change' && places && <Suspense><ChangeSync baseId={base.id} sync={sync} {...places} onChanged={done} onClose={close} /></Suspense>}
      {asks === 'takeOver' && places && <TakeOver baseId={base.id} sync={sync} all={all} copyBaseId={places.copy.baseId} onDone={done} onClose={close} />}
      {asks === 'end' && <Sure title={t('End this sync?')} text={END} button={t('End the sync')} onYes={() => end(params).then(done)} onClose={close} />}
    </>
  );
}
async function end(params: { baseId: Id<'base'>; syncId: Id<'sync'> }): Promise<void> {
  await call('endSync', { params });
  say(t('The sync is ended. The copy is an ordinary table now.'));
}
