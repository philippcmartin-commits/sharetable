import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { SsoFinished } from '@sharetable/shared';
import { Front } from '../account/Front.tsx';
import { ApiError, messageOf } from '../api/ApiError.ts';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Loading } from '../parts/Loading.tsx';
import { TextField } from '../parts/TextField.tsx';
import { say } from '../parts/Toasts.tsx';
import { goTo } from '../state/place.ts';
import { sessionBegun, signedInAs, useSession } from '../state/session.ts';
import { takePlace } from './offer.ts';

type Now = { state: 'working' } | { state: 'confirmed' } | { state: 'code'; problem: string | null } | { state: 'failed'; problem: string };

/** Where the provider sends the browser back to. Whatever was begun is finished here, once. */
export function Returned() {
  const session = useSession();
  // The question who is signed in has to be answered first: finishing ends the session that it is about.
  return session.state === 'loading' ? <Loading what={t('Signing in')} /> : <Finish />;
}
function Finish() {
  const [now, setNow] = useState<Now>({ state: 'working' });
  const [code, setCode] = useState('');
  const finish = useCallback(async (entered?: string) => {
    setNow({ state: 'working' });
    try { await arrive(await call('finishSso', { body: entered ? { code: entered } : {} }), () => { setNow({ state: 'confirmed' }); }); } catch (error) {
      const needsCode = error instanceof ApiError && error.code === 'secondFactorNeeded';
      setNow(needsCode ? { state: 'code', problem: entered ? messageOf(error) : null } : { state: 'failed', problem: messageOf(error) });
    }
  }, []);
  const begun = useRef(false);
  useEffect(() => { if (!begun.current) { begun.current = true; void finish(); } }, [finish]);
  if (now.state === 'working') return <Loading what={t('Signing in')} />;
  if (now.state === 'confirmed') return <Front title={t('That worked')}><p role="status">{t('You can close this tab and go on in the other one.')}</p></Front>;
  if (now.state === 'failed') {
    return (
      <Front title={t('That didn’t work')}>
        <FormError>{now.problem}</FormError>
        <Button look="main" wide onClick={() => { goTo(signedInAs() ? { page: 'account' } : takePlace(), { replace: true }); }}>{t('Back')}</Button>
      </Front>
    );
  }
  return (
    <Front title={t('One more step')}>
      <form onSubmit={(event) => { event.preventDefault(); void finish(code); }}>
        <TextField label={t('Code')} hint={t('From your authenticator app, or one of your recovery codes.')} autoComplete="one-time-code" required autoFocus value={code} onChange={setCode} />
        <FormError>{now.problem}</FormError>
        <Button look="main" type="submit" wide>{t('Continue')}</Button>
      </form>
    </Front>
  );
}
async function arrive({ did }: SsoFinished, onConfirmed: () => void): Promise<void> {
  if (did === 'tie') { goTo({ page: 'account' }, { replace: true }); say(t('The account is connected.')); return; }
  // In this order: the app may load the page anew, in the language of the person, and what is finished can't be finished twice.
  if (did === 'confirm') onConfirmed(); else goTo(did === 'signIn' ? takePlace() : { page: 'home' }, { replace: true });
  await sessionBegun();
}
