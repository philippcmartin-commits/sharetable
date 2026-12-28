import { useEffect, useRef } from 'react';
import { t } from '@sharetable/shared';
import type { AwakeState, BackupsAnswer, NetworkAnswer } from '@sharetable/shared';
import { useBackups } from '../admin/useBackups.ts';
import { useNetwork } from '../admin/useNetwork.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { Go } from '../shell/Go.tsx';
import { PURPOSES, goTo } from '../state/place.ts';
import type { Place, Purpose } from '../state/place.ts';
import { useWorkspaces } from '../state/places.ts';
import { AwakeStep } from './AwakeStep.tsx';
import { BackupsStep } from './BackupsStep.tsx';
import { End } from './End.tsx';
import { OthersStep } from './OthersStep.tsx';
import { WorkspaceStep } from './WorkspaceStep.tsx';
import { stateOf, stepAfter, stepAt, stepBefore, stepsFor } from './steps.ts';
import type { Facts, StepName } from './steps.ts';
import { PURPOSE_TEXTS, STATE_TEXTS, STEP_TITLES } from './texts.ts';
import styles from './FirstSteps.module.css';

type At = Extract<Place, { page: 'firstSteps' }>;
interface First { network: NetworkAnswer; backups: BackupsAnswer; awake: AwakeState }

/** Leads whoever has just made a new ShareTable through the first settings. Everything here can also be found under "Users and settings". */
export default function FirstSteps({ place, mayManageUsers }: { place: At; mayManageUsers: boolean }) {
  return (
    <div className={styles['page']}>
      <header><h1>{t('First steps')}</h1><Go to={{ page: 'home' }}>{t('Leave the first steps')}</Go></header>
      {place.purpose === null ? <Choose /> : <Loaded purpose={place.purpose} wanted={place.step} mayManageUsers={mayManageUsers} />}
    </div>
  );
}
function Choose() {
  return (
    <section className={styles['step']} aria-label={t('What is this computer?')}>
      <h2>{t('What is this computer?')}</h2>
      <p>{t('The one that ShareTable runs on. Which steps follow depends on it.')}</p>
      <ul className={styles['purposes']}>
        {PURPOSES.map((purpose) => (
          <li key={purpose}><Go to={{ page: 'firstSteps', purpose, step: null, secret: '' }}><strong>{PURPOSE_TEXTS[purpose].title}</strong><span>{PURPOSE_TEXTS[purpose].text}</span></Go></li>
        ))}
      </ul>
    </section>
  );
}
function Loaded(props: { purpose: Purpose; wanted: string | null; mayManageUsers: boolean }) {
  const { data, state, reload, ...rest } = useLoad<First>('first-steps', async () => {
    const [network, backups, status] = await Promise.all([call('readNetwork'), call('readBackups'), call('readStatus')]);
    return { network, backups, awake: status.awake };
  });
  if (!data) return state === 'failed' ? <Failed error={'error' in rest ? rest.error : null} onRetry={reload} /> : <Loading />;
  return <Steps {...props} first={data} reload={reload} />;
}
function Steps({ purpose, wanted, mayManageUsers, first, reload }: { purpose: Purpose; wanted: string | null; mayManageUsers: boolean; first: First; reload: () => void }) {
  const network = useNetwork(first.network);
  const backups = useBackups(first.backups);
  const { data: workspaces } = useWorkspaces();
  const facts: Facts = { network: network.now, backups: backups.now, awake: first.awake, workspaces: workspaces?.length ?? null };
  const steps = stepsFor(purpose, mayManageUsers);
  const step = stepAt(steps, wanted);
  const to = (next: StepName | 'end'): At => ({ page: 'firstSteps', purpose, step: next, secret: '' });
  const before = stepBefore(steps, step);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  // Whoever can't see the page hears which step came. Not at the beginning, where nobody has pressed anything.
  useEffect(() => { if (shown.current !== step) heading.current?.focus(); shown.current = step; }, [step]);
  return (
    <>
      <nav aria-label={t('Steps')}>
        <ol className={styles['steps']}>
          {steps.map((one) => {
            const state = stateOf(one, facts);
            const content = <><span className={styles['mark']}>{state === 'done' && <Icon name="check" />}</span><span>{STEP_TITLES[one]}</span><span className={styles['state']}>{STATE_TEXTS[state]}</span></>;
            return <li key={one} data-state={state}>{one === 'account' ? <div>{content}</div> : <Go to={to(one)} current={one === step}>{content}</Go>}</li>;
          })}
        </ol>
      </nav>
      <section className={styles['step']} aria-label={STEP_TITLES[step]}>
        <h2 ref={heading} tabIndex={-1}>{STEP_TITLES[step]}</h2>
        {step === 'others' && <OthersStep {...network} mayInvite={mayManageUsers} />}
        {step === 'awake' && <AwakeStep awake={first.awake} onChanged={reload} />}
        {step === 'backups' && <BackupsStep {...backups} />}
        {step === 'workspace' && <WorkspaceStep workspaces={workspaces ?? []} />}
        {step === 'end' && <End steps={steps} facts={facts} purpose={purpose} />}
        <footer>
          {before && <Button onClick={() => { goTo(to(before)); }}>{t('Back')}</Button>}
          {step === 'end' ? <Button look="main" onClick={() => { goTo({ page: 'home' }); }}>{t('Go to the workspaces')}</Button>
            : stateOf(step, facts) === 'open' ? <Button onClick={() => { goTo(to(stepAfter(steps, step))); }}>{t('Leave out|a step')}</Button>
              : <Button look="main" onClick={() => { goTo(to(stepAfter(steps, step))); }}>{t('Next')}</Button>}
        </footer>
      </section>
    </>
  );
}
