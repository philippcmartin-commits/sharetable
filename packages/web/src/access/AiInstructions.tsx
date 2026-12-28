import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { AiHint } from '../admin/AiHint.tsx';
import { Instructions } from '../admin/Instructions.tsx';
import { call } from '../api/call.ts';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import styles from './Separate.module.css';

/** What every AI is told about this base. */
export function AiInstructions({ base }: { base: BaseDescription }) {
  const params = { baseId: base.id };
  const ask = () => call('readBaseInstructions', { params });
  const loaded = useLoad(`ai-instructions-${base.id}`, ask);
  return (
    <section className={styles['section']} aria-label={t('Instructions for AI')}>
      <h2>{t('Instructions for AI')}</h2>
      <p className={styles['note']}>{t('Every AI connected to this base reads these instructions, they are no secret from people who can read the base, and an AI follows them with the rights of whoever connected it.')}</p>
      <AiHint className={styles['note']} />
      {loaded.state === 'loading' && <Loading what={t('Loading the instructions')} />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {loaded.state === 'ready' && (
        <Instructions now={loaded.data} load={() => { loaded.reload(); return ask(); }}
          save={async (text, ifRevision) => { await call('setBaseInstructions', { params, body: { text, ifRevision } }); loaded.reload(); }} />
      )}
    </section>
  );
}
