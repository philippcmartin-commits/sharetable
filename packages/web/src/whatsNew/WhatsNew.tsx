import { useEffect } from 'react';
import { t } from '@sharetable/shared';
import type { NewsAnswer, NewsKind, NewsVersion, SessionInfo, UpdatesAnswer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { RichText } from '../parts/RichText.tsx';
import { Say } from '../parts/Say.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { Day } from '../parts/When.tsx';
import { Go } from '../shell/Go.tsx';
import { sawNews } from './seen.ts';
import styles from './WhatsNew.module.css';

const HEADINGS: Record<NewsKind, string> = { new: t('New|in a version'), changed: t('Changed'), fixed: t('Fixed'), security: t('Security') };

/** What each version brought. Only for people whom the session tells which version runs. */
export default function WhatsNew({ info }: { info: SessionInfo }) {
  const loaded = useLoad<NewsAnswer>('whats-new', () => call('readNews'));
  useEffect(() => { if (loaded.data) sawNews(info); }, [info, loaded.data]);
  return (
    <div className={styles['page']}>
      <h1>{t('What’s new')}</h1>
      {loaded.data?.isPartlyEnglish && <p className={styles['hint']}>{t('Some of these lines are not translated yet.')}</p>}
      {info.canManageSettings && !info.viewingAs && <NewerHint />}
      {loaded.state === 'loading' && <Loading what={t('Loading what is new')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.data?.versions.length === 0 && <Empty title={t('Nothing to read here')}><p>{t('This copy of ShareTable came without a list of its changes.')}</p></Empty>}
      {loaded.data?.versions.map((one) => <Version key={one.version ?? ''} one={one} installed={loaded.data.installed} withSteps={info.canManageSettings} />)}
    </div>
  );
}
/** `withSteps`: names the steps of the database, which only matter to whoever runs the server. */
function Version({ one: { version, date, sections }, installed, withSteps }: { one: NewsVersion; installed: string | null; withSteps: boolean }) {
  const title = version === null ? t('Not released yet') : t('Version {version}', { version });
  return (
    <section aria-label={title} className={styles['version']}>
      <header>
        <h2>{title}</h2>
        {date && <Day of={date} />}
        {version === installed && <strong className={styles['mark']}>{version === null ? t('Runs here, from the source') : t('Installed')}</strong>}
      </header>
      {sections.map(({ kind, lines }) => (
        <div key={kind} className={styles['kind']} data-kind={kind}>
          <h3>{HEADINGS[kind]}</h3>
          <RichText text={lines.map(({ text, step }) => `- ${text}${withSteps && step !== null ? ` ${t('(step {number} of the database)', { number: String(step) })}` : ''}`).join('\n')} />
        </div>
      ))}
      {sections.length === 0 && <p className={styles['small']}>{t('Nothing yet.')}</p>}
    </section>
  );
}
/** For whoever can do something about it. If it can't be loaded, nothing is missing here. */
function NewerHint() {
  const { data } = useLoad<UpdatesAnswer>('updates', () => call('readUpdates'));
  const newest = data?.isPossible ? data.newer[0] : undefined;
  return newest ? <p className={styles['hint']}><Say text="Version {version} is out. <link>See what it brings and how to update</link>"
    version={newest.version} link={(words) => <Go to={{ page: 'admin', section: 'server' }}>{words}</Go>} /></p> : null;
}
