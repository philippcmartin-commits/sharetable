import { useEffect, useState } from 'react';
import { t } from '@toastable/shared';
import type { InstallState, InstallTrouble } from '@toastable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Sure } from '../parts/Sure.tsx';
import styles from './Server.module.css';

const TROUBLES: Record<InstallTrouble, string> = {
  notLoaded: t('It could not be downloaded. Is this computer connected to the internet? Try again a little later.'),
  notSigned: t('What was downloaded isn’t signed by whoever makes Toastable, or was changed on the way. Nothing of it was used.'),
  notForThisSystem: t('This release has nothing for the system of this computer. Use the page of the version.'),
  notTaken: t('The new version didn’t run here.'),
};
const LOOK_MS = 1000;
/** Longer than it takes with a large database on a slow computer. */
const LONG_MS = 4 * 60_000;

/** Follows the installation until the new version answers, and loads the page anew then: it is a part of the version. */
function useArrival(wanted: string | null, reload: () => void): { isLate: boolean } {
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    if (wanted === null) return;
    const began = Date.now();
    let isOver = false;
    let next: ReturnType<typeof setTimeout> | undefined;
    const look = async (): Promise<void> => {
      try {
        const answer = await call('readUpdates');
        if (isOver) return;
        if (answer.isPossible && answer.installed === wanted) { location.reload(); return; }
        reload();
      } catch { if (!isOver) setLate(Date.now() - began > LONG_MS); }
      if (!isOver) next = setTimeout(() => { void look(); }, LOOK_MS);
    };
    next = setTimeout(() => { void look(); }, LOOK_MS);
    return () => { isOver = true; clearTimeout(next); };
  }, [wanted, reload]);
  return { isLate };
}

/** The button that puts the newest version in place, how far that is, and why it didn't work. */
export function InstallUpdate({ state: { doing, failed }, newest, reload }: { state: InstallState; newest: string; reload: () => void }) {
  const [isAsking, setAsking] = useState(false);
  const { isLate } = useArrival(doing?.version ?? null, reload);
  const percent = Math.round((doing?.part ?? 0) * 100);
  return (
    <>
      <div role="status">
        {doing?.step === 'loading' && <p>{t('Version {version} is being downloaded: {percent} %', { version: doing.version, percent })}</p>}
        {doing?.step === 'installing' && <p>{t('Version {version} is being installed. Toastable stops for about half a minute, and this page comes back by itself.', { version: doing.version })}</p>}
        {isLate && <p>{t('This takes longer than usual. On the computer that Toastable runs on, open the app “Toastable” and look there.')}</p>}
        {!doing && failed && <>
          <p><strong className={styles['little']}>{t('Version {version} was not installed.', { version: failed.version })}</strong> {TROUBLES[failed.trouble]} {t('The version from before goes on, with all data.')}</p>
          {failed.said !== '' && <details><summary>{t('Details')}</summary><pre className={styles['said']}>{failed.said}</pre></details>}
        </>}
      </div>
      {doing && <progress max={100} value={doing.step === 'loading' ? percent : undefined} aria-label={t('Installing version {version}', { version: doing.version })} />}
      {!doing && <div className={styles['buttons']}><Button look="main" onClick={() => { setAsking(true); }}>{t('Update to version {version}', { version: newest })}</Button></div>}
      {isAsking && (
        <Sure title={t('Update to version {version}?', { version: newest })} button={t('Update')} look="main" onClose={() => { setAsking(false); }}
          text={[t('Toastable downloads it, checks its signature and copies the database. Then it stops for about half a minute, and nobody can work in that time.'),
            t('If the new version doesn’t run, this one comes back with all data.')].join(' ')}
          onYes={async () => { await call('installUpdate', { body: { version: newest } }); reload(); }} />
      )}
    </>
  );
}
