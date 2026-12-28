import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { SessionInfo } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { say } from '../parts/Toasts.tsx';
import { loadSession } from '../state/session.ts';
import { FormError } from '../parts/FormError.tsx';
import { RecoveryCodes } from './RecoveryCodes.tsx';
import { TotpSetup } from './TotpSetup.tsx';
import styles from './SecondFactor.module.css';

interface Setup { secret: string; link: string }

export function SecondFactor({ info, onChanged }: { info: SessionInfo; onChanged: () => void }) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<'start' | 'off' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const start = (): void => {
    if (busy !== null) return;
    setBusy('start');
    setProblem(null);
    call('startTotp').then(
      (answer) => { setSetup(answer); },
      (error: unknown) => { setProblem(messageOf(error)); },
    ).finally(() => { setBusy(null); });
  };
  const turnOff = (): void => {
    if (busy !== null) return;
    setBusy('off');
    setProblem(null);
    call('removeTotp').then(async () => {
      await loadSession();
      onChanged();
      say(t('Two-step sign-in is off.'));
    }, (error: unknown) => { setProblem(messageOf(error)); }).finally(() => { setBusy(null); });
  };
  const finished = (recoveryCodes: string[]): void => {
    setSetup(null);
    setCodes(recoveryCodes);
  };
  const closedCodes = (): void => {
    setCodes(null);
    void loadSession().then(onChanged);
  };
  return (
    <section className={styles['section']} aria-labelledby="second-factor-title">
      <h2 id="second-factor-title">{t('Second factor')}</h2>
      {setup ? (
        <TotpSetup secret={setup.secret} link={setup.link} replacing={info.secondFactor}
          onCancel={() => { setSetup(null); }} onFinished={finished} />
      ) : info.secondFactor ? (
        <>
          <p>{t('An authenticator app is set up.')} <span className={styles['count']}>{tCount(info.recoveryCodesLeft, '{count} recovery code left.', '{count} recovery codes left.')}</span></p>
          <div className={styles['actions']}>
            <Button onClick={start} busy={busy === 'start'} disabled={busy === 'off'}>{t('New codes')}</Button>
            <Button look="danger" onClick={turnOff} busy={busy === 'off'} disabled={busy === 'start'}>{t('Turn off')}</Button>
          </div>
          <FormError>{problem}</FormError>
        </>
      ) : (
        <>
          <p>{t('No authenticator app is set up. A code from it is asked when you sign in.')}</p>
          {info.mustSetUpTotp && <p className={styles['count']}>{t('An admin asks everyone here to set one up.')}</p>}
          <div className={styles['actions']}>
            <Button look="main" onClick={start} busy={busy === 'start'}>{t('Set up an authenticator app')}</Button>
          </div>
          <FormError>{problem}</FormError>
        </>
      )}
      {codes && <RecoveryCodes codes={codes} onClose={closedCodes} />}
    </section>
  );
}

