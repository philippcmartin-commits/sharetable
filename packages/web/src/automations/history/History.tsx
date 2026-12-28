import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id } from '@sharetable/shared';
import { Empty } from '../../parts/Loading.tsx';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import { RunList } from './RunList.tsx';
import { RunPage } from './RunPage.tsx';
import styles from './History.module.css';

/** What has run: the list on the left, one run on the right. On small screens one of them at a time. */
export function History({ base, automationId, name, openRun }: { base: BaseDescription; /** null: of all automations. */ automationId: Id<'automation'> | null; /** Of the automation. */ name: string | undefined;
  openRun: Id<'run'> | null }) {
  const place = (runs: Id<'run'> | 'all') => basePlace(base.id, { part: 'automations', automationId, runs });
  const back = (to: ReactNode): ReactNode => <span className={styles['back']}>{to}</span>;
  return (
    <div className={styles['history']} data-run={openRun ? '' : undefined}>
      <RunList base={base} automationId={automationId} name={name} openRun={openRun} place={place} />
      <div className={styles['run']}>
        {openRun ? <RunPage key={openRun} base={base} runId={openRun} place={place} back={back(<Go to={place('all')} label={t('All runs in this list')}>{t('‹ Runs')}</Go>)} />
          : <div className={styles['nothing']}><Empty title={t('Choose a run')}><p>{t('It shows what started it, what each step read and gave, and where it went wrong.')}</p></Empty></div>}
      </div>
    </div>
  );
}
