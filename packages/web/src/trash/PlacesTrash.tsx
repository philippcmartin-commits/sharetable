import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { TrashedPlace } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { loadWorkspaces } from '../state/places.ts';
import styles from './PlacesTrash.module.css';

const WHEN = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' });
const KIND: Record<TrashedPlace['kind'], string> = { workspace: t('Workspace'), base: t('Base') };

export default function PlacesTrash({ onClose }: { onClose: () => void }) {
  const loaded = useLoad('trashedPlaces', () => call('listTrashedPlaces').then((answer) => answer.places));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const restore = (place: TrashedPlace): void => {
    if (busyId !== null) return;
    setBusyId(place.id);
    setNote(null);
    tell(call('restorePlace', { body: { id: place.id } }).then(async () => {
      await loadWorkspaces();
      loaded.reload();
      setNote(t('"{name}" was restored.', { name: place.name }));
    }).finally(() => { setBusyId(null); }));
  };
  return (
    <Dialog title={t('Deleted workspaces and bases')} onClose={onClose} size="l" actions={<Button onClick={onClose}>{t('Close')}</Button>}>
      <p className={styles['note']}>{t('Restore a workspace or base to see it again. An admin sets how long trash keeps things.')}</p>
      {note && <p role="status" className={styles['done']}>{note}</p>}
      {loaded.state === 'loading' && <Loading what={t('Loading the trash')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && (loaded.data.length === 0
        ? <p className={styles['note']}>{t('Nothing in the trash')}</p>
        : (
          <ul className={styles['list']}>
            {loaded.data.map((place) => (
              <li key={place.id} className={styles['item']}>
                <div className={styles['what']}>
                  <p className={styles['name']}>{place.name}</p>
                  <p className={styles['meta']}>{KIND[place.kind]} · {t('Deleted {when}', { when: WHEN.format(new Date(place.deletedAt)) })}</p>
                </div>
                <Button busy={busyId === place.id} disabled={busyId !== null && busyId !== place.id}
                  aria-label={t('Restore {name}', { name: place.name })} onClick={() => { restore(place); }}>{t('Restore')}</Button>
              </li>
            ))}
          </ul>
        ))}
    </Dialog>
  );
}
