import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { StatusAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { sizeText } from '../files/fileKinds.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { When } from '../parts/When.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { Go } from '../shell/Go.tsx';
import { NewerVersions } from './NewerVersions.tsx';
import { StayingAwake } from './StayingAwake.tsx';
import styles from './Server.module.css';

/** Below this, backups and uploads can fail soon. The same limit as for the warning about backups. */
const LITTLE_SPACE = 5_000_000_000;
/** Who is there changes all the time. */
const AGAIN_MS = 15_000;
const SYSTEMS: Record<StatusAnswer['system'], string> = { windows: 'Windows', mac: 'Mac', linux: 'Linux', other: t('another system') }; // no text

/** How the server is doing, for whoever runs it. */
export function Server() {
  const loaded = useLoad<StatusAnswer>('admin-status', () => call('readStatus'));
  const { reload } = loaded;
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) reload(); }, AGAIN_MS);
    return () => { clearInterval(timer); };
  }, [reload]);
  if (loaded.state === 'loading') return <Loading what={t('Loading the state of the server')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={reload} />;
  const { version, startedAt, system, address, dataFolder, disk, used, backups, connected, awake } = loaded.data;
  const isLittle = disk !== null && disk.freeBytes < LITTLE_SPACE;
  return (
    <section className={styles['section']} aria-label={t('This server')}>
      <header><h2>{t('This server')}</h2><Go to={{ page: 'overview', workspaceId: null }}>{t('Overview of the bases')}</Go></header>
      <dl className={styles['facts']}>
        <Fact name={t('Version')}>{version === 'from the source' ? t('from the source') : version}</Fact>
        <Fact name={t('Running since')}><Say text="{when} on {system}" when={<When at={startedAt} isSince />} system={SYSTEMS[system]} /></Fact>
        <Fact name={t('Address in links')}>{address}</Fact>
        <Fact name={t('Data folder')}><code>{dataFolder}</code></Fact>
        <Fact name={t('Tables take')}>{sizeText(used.database)}</Fact>
        <Fact name={t('Files take')}>{sizeText(used.files)}</Fact>
        <Fact name={t('Free on the disk')}>
          {disk ? t('{part} of {whole}', { part: sizeText(disk.freeBytes), whole: sizeText(disk.totalBytes) }) : t('The system doesn’t say')}
          {isLittle && <strong className={styles['little']}>{t('Little space. Uploads and backups may fail.')}</strong>}
        </Fact>
        <Fact name={t('Last good backup')}>
          {backups.lastGood ? <span><When at={backups.lastGood} /></span> : <strong className={styles['little']}>{backups.folders === 0 ? t('None. Choose a folder for backups.') : t('None yet')}</strong>}
          <Go to={{ page: 'admin', section: 'backups' }}>{t('Backups')}</Go>
        </Fact>
      </dl>
      <NewerVersions />
      <section className={styles['group']} aria-label={t('Who is here')}>
        <h3>{t('Who is here')}</h3>
        <ul className={styles['people']}>
          {connected.map(({ user, windows, since }) => (
            <li key={user.id}><span>{user.name}</span><span className={styles['small']}><Say text="{windows}, came {when}" windows={tCount(windows, '{count} window', '{count} windows')} when={<When at={since} />} /></span></li>
          ))}
        </ul>
        {connected.length === 0 && <p className={styles['small']}>{t('Nobody has the app open.')}</p>}
      </section>
      <section className={styles['group']} aria-label={t('Staying awake')}>
        <h3>{t('Staying awake')}</h3>
        <StayingAwake awake={awake} onChanged={reload} />
      </section>
    </section>
  );
}
const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;
