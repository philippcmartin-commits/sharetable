import { useEffect } from 'react';
import { t } from '@sharetable/shared';
import type { AiConnection } from '@sharetable/shared';
import { reachLines } from '../account/tokenRights.ts';
import { call } from '../api/call.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { When } from '../parts/When.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { callsText, programText } from './aiTexts.ts';
import styles from './Ai.module.css';

/** Whoever has just connected a program looks here whether it worked. */
const AGAIN_MS = 15_000;

/** Which tokens an AI has used in the last 30 days, newest first. */
export function AiConnections() {
  const loaded = useLoad('admin-ai-connections', () => call('listAiConnections').then(({ connections }) => connections));
  const { reload } = loaded;
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) reload(); }, AGAIN_MS);
    return () => { clearInterval(timer); };
  }, [reload]);
  return (
    <section className={styles['group']} aria-label={t('Connected in the last 30 days')}>
      <h3>{t('Connected in the last 30 days')}</h3>
      {loaded.state === 'loading' && <Loading what={t('Loading connections')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={reload} />}
      {loaded.state === 'ready' && (loaded.data.length === 0 ? <p className={styles['small']}>{t('No AI has used a token yet.')}</p>
        : <ul className={styles['connections']}>{loaded.data.map((one) => <Connection key={one.tokenId} connection={one} />)}</ul>)}
      <p className={styles['small']}>{t('To end a connection, its owner removes the token, or lets it do less. Only numbers are kept, not what was asked or answered.')}</p>
    </section>
  );
}
const Connection = ({ connection: { tokenName, isThere, owner, program, lastAt, calls, reach } }: { connection: AiConnection }) => (
  <li>
    <p className={styles['name']}>{tokenName}{!isThere && <span className={styles['gone']}>{t('Token removed')}</span>}</p>
    <p className={styles['small']}>{owner.name} · {programText(program)}</p>
    {reach && reachLines({ ...reach, bases: reach.bases.map(({ name }) => name) }).map((line) => <p key={line} className={styles['small']}>{line}</p>)}
    <p className={styles['small']}><Say text="Last used {when}" when={<When at={lastAt} />} /> · {callsText(calls)}</p>
  </li>
);
