import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, SnapshotSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Empty } from '../../parts/Loading.tsx';
import { Sure } from '../../parts/Sure.tsx';
import { say } from '../../parts/Toasts.tsx';
import { When } from '../../parts/When.tsx';
import { Restore } from './Restore.tsx';
import { byText, contentText, nameOf } from './snapshotTexts.ts';
import styles from './Snapshots.module.css';

interface Props { base: BaseDescription; snapshots: readonly SnapshotSummary[]; /** Whether the person may make a base in this workspace. */ mayMake: boolean; onDeleted: () => void }
export function SnapshotList({ base, snapshots, mayMake, onDeleted }: Props) {
  const [asking, setAsking] = useState<{ what: 'restore' | 'delete'; snapshot: SnapshotSummary } | null>(null);
  const [started, setStarted] = useState<Id<'move'> | null>(null);
  // The list can be long, and what was started shows above it.
  useEffect(() => { if (started) document.getElementById(`move-${started}`)?.focus(); }, [started]);
  const close = (): void => { setAsking(null); };
  if (snapshots.length === 0) {
    return <Empty title={t('No snapshots yet')}><p>{t('Take one before you change a lot. One is also taken by itself once a day if something changed, unless the settings of this server say otherwise.')}</p></Empty>;
  }
  return (
    <section className={styles['kept']} aria-label={t('Kept snapshots')}>
      <p className={styles['note']}>{t('Those that people took stay until somebody deletes them. Of those taken by themselves the oldest go first.')}</p>
      {!mayMake && <p className={styles['note']}>{t('Restoring one makes a new base, and your role in this workspace doesn’t allow that.')}</p>}
      <ul>
        {snapshots.map((snapshot) => (
          <li key={snapshot.id}>
            <div className={styles['what']}>
              <h3>{nameOf(snapshot)}</h3>
              <p><When at={snapshot.takenAt} /> · {byText(snapshot)}</p>
              <p>{contentText(snapshot)}</p>
            </div>
            <div className={styles['actions']}>
              {mayMake && <Button aria-label={t('Restore {name}', { name: nameOf(snapshot) })} onClick={() => { setAsking({ what: 'restore', snapshot }); }}>{t('Restore')}</Button>}
              <IconButton icon="trash" label={t('Delete {name}', { name: nameOf(snapshot) })} onClick={() => { setAsking({ what: 'delete', snapshot }); }} />
            </div>
          </li>
        ))}
      </ul>
      {asking?.what === 'restore' && <Restore base={base} snapshot={asking.snapshot} onStarted={setStarted} onClose={close} />}
      {asking?.what === 'delete' && (
        <Sure title={t('Delete "{name}"?', { name: nameOf(asking.snapshot) })}
          text={t('The snapshot is deleted for good. This can’t be undone. The base itself and bases that were restored from it stay as they are.')} button={t('Delete snapshot')} onClose={close}
          onYes={async () => {
            await call('removeSnapshot', { params: { baseId: base.id, snapshotId: asking.snapshot.id } });
            say(t('Snapshot "{name}" was deleted.', { name: nameOf(asking.snapshot) }));
            onDeleted();
          }} />
      )}
    </section>
  );
}
