import { useState } from 'react';
import { t, tCount } from '@toastable/shared';
import type { NewerVersion, UpdatesAnswer } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { RichText } from '../parts/RichText.tsx';
import { Say } from '../parts/Say.tsx';
import { say } from '../parts/Toasts.tsx';
import { Day, When } from '../parts/When.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { InstallUpdate } from './InstallUpdate.tsx';
import styles from './Server.module.css';

/** Whether there is a newer version. Nothing at all if this copy doesn't say where the project lies. Nothing comes without a click. */
export function NewerVersions() {
  const { data, reload } = useLoad<UpdatesAnswer>('updates', () => call('readUpdates'));
  const [isBusy, setBusy] = useState(false);
  if (!data?.isPossible) return null;
  const { isOn, installed, project, lookedAt, isFailed, newer, install } = data;
  const newest = newer[0]?.version;
  const run = async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try { await work(); } catch (error) { say(messageOf(error), { bad: true }); }
    setBusy(false);
    reload();
  };
  const look = () => call('lookForUpdates');
  const change = (on: boolean) => run(async () => { await call('updateSettings', { body: { askForUpdates: on } }); if (on) await look(); });
  return (
    <section className={styles['group']} aria-label={t('Newer versions')}>
      <h3>{t('Newer versions')}</h3>
      <div role="status">
        {!isOn && <p>{t('Off. Nobody is told when a newer version is out.')}</p>}
        {isOn && newer.length > 0 && <p>{tCount(newer.length, 'There is a newer version.', 'There are {count} newer versions.')} {t('Version {version} runs here.', { version: installed })}</p>}
        {isOn && newer.length === 0 && lookedAt !== null && <p>{t('No newer version is known.')} {t('Version {version} runs here.', { version: installed })}</p>}
        {isOn && lookedAt !== null && <p className={styles['small']}><Say text="Last looked {when}." when={<When at={lookedAt} />} />{isFailed && ` ${t('Since then nobody answered.')}`}</p>}
        {isOn && lookedAt === null && <p>{isFailed ? t('Nobody has answered so far. Toastable tries again by itself.') : t('Nobody has looked yet.')}</p>}
      </div>
      {newer.map((one) => <Newer key={one.version} one={one} project={project} />)}
      {newest !== undefined && install && <InstallUpdate state={install} newest={newest} reload={reload} />}
      {newest !== undefined && !install && <p>
        {t('To update, open the page of the version, download the folder for your system, unpack it, and start the installer in it as you did the first time.')}{' '}
        {t('It copies the database first, and goes back to this version if the new one doesn’t start.')}
      </p>}
      <p className={styles['small']}>
        {t('Once a day, Toastable asks the page of the project on GitHub for its list of versions.')}{' '}
        {t('The request says nothing about you, your data or this installation, but GitHub sees the internet address it comes from, as with every visit. Nothing is downloaded or installed by itself.')}
      </p>
      <div className={styles['buttons']}>
        {isOn && <Button disabled={isBusy} onClick={() => { void run(look); }}>{t('Look now')}</Button>}
        <Button disabled={isBusy} onClick={() => { void change(!isOn); }}>{isOn ? t('Stop looking') : t('Look for newer versions')}</Button>
      </div>
    </section>
  );
}
/** `text` was written by others: links in it count only if they stay with the project. */
const Newer = ({ one: { version, date, isSecurity, isRepair, text, address }, project }: { one: NewerVersion; project: string }) => (
  <article aria-label={t('Version {version}', { version })} className={styles['newer']}>
    <header>
      <h4>{t('Version {version}', { version })}</h4>
      {date && <Day of={date} />}
      {isSecurity && <strong className={styles['little']}>{t('Repairs a security hole')}</strong>}
      {isRepair && <span className={styles['small']}>{t('Only repairs, nothing else changes')}</span>}
    </header>
    {text !== '' && <details><summary>{t('What it brings')}</summary><RichText text={text} linksBelow={project} /></details>}
    <a href={address} target="_blank" rel="noopener noreferrer">{t('Page of version {version}', { version })}</a>
  </article>
);
