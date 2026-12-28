import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { mayUseSnapshots } from '../../structure/rights.ts';
import { follow, show, useMoves } from '../moves.ts';
import { phaseText, problemText } from '../moveTexts.ts';
import styles from './Snapshots.module.css';

/** Inside a window that is about to change much: a snapshot before it. Nothing for people who can't take one. `name`: what it will be called. */
export function SnapshotFirst({ base, name }: { base: BaseDescription; name: string }) {
  const [id, setId] = useState<Id<'move'> | null>(null);
  const move = useMoves().find((one) => one.id === id);
  // Whoever sees it here needs no message about it.
  useEffect(() => (id ? show(id) : undefined), [id]);
  const { busy, submit, error } = useSubmit(async () => {
    const started = await call('takeSnapshot', { params: { baseId: base.id }, body: { name: name.slice(0, 255) } });
    follow(started);
    setId(started.id);
  });
  if (!mayUseSnapshots(base)) return null;
  const isOpen = move?.status === 'waiting' || move?.status === 'running';
  return (
    <div className={styles['first']}>
      {move?.status !== 'ready' && <Button busy={busy || isOpen} onClick={submit}>{t('Take a snapshot first')}</Button>}
      <p role="status">
        {!move ? t('It keeps the whole base as it is now, so nothing is gone for good.') : move.status === 'waiting' ? `${phaseText(move)} ${t('Go on when it is ready.')}`
          : isOpen ? t('{phase}. Go on when it is ready.', { phase: phaseText(move) })
          : move.status === 'ready' ? t('The snapshot “{name}” is ready.', { name: move.name }) : problemText('snapshot', move.problem).why}
      </p>
      <FormError>{error}</FormError>
    </div>
  );
}
