import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaserowLook, Id } from '@sharetable/shared';
import { ImportServersDialog } from '../../admin/ImportServers.tsx';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { signedInAs } from '../../state/session.ts';
import { Kinds } from '../Kinds.tsx';
import { withHelp } from '../problems.ts';
import { Step } from '../Step.tsx';
import { useStoppable } from '../useStoppable.ts';
import { LOGINS, loginOf, missingIn } from './baserowTexts.ts';
import type { Entered, Missing } from './baserowTexts.ts';
import type { Refused } from './BaserowWay.tsx';
import styles from '../MovingIn.module.css';

/** What every step needs. `onRefused`: something is wrong with the address or the login, which is told beside its field. */
export interface StepProps { workspaceId: Id<'workspace'>; isShown: boolean; entered: Entered; onRefused: (refused: Refused) => void; onBack: () => void }
/** null: it is about something else. */
export function refusedIn(error: unknown): Refused | null {
  if (!(error instanceof ApiError)) return null;
  const at = (['address', 'login'] as const).find((part) => error.path.includes(part));
  return at ? { at, message: error.message } : null;
}

export function LoginStep({ workspaceId, isShown, entered, refused, onEntered, onDatabases, onRefused, onBack }: StepProps & {
  refused: Refused | null; onEntered: (entered: Entered) => void; onDatabases: (databases: BaserowLook['databases']) => void;
}) {
  const { address, kind, token, email, password } = entered;
  const [tried, setTried] = useState(false);
  const [managesServers, setManagesServers] = useState(false);
  const missing: Missing = tried ? missingIn(entered) : {};
  const { ask, stop } = useStoppable();
  const { busy, submit, error } = useSubmit(() => ask(async (signal) => {
    setTried(true);
    if (Object.keys(missingIn(entered)).length > 0) return;
    try { onDatabases((await withHelp(() => call('lookAtBaserow', { params: { workspaceId }, body: { address: address.trim(), login: loginOf(entered) }, signal }))).databases); } catch (failed) {
      const about = signal.aborted ? null : refusedIn(failed);
      if (!about) throw failed;
      onRefused(about);
    }
  }));
  const edit = (changes: Partial<Entered>): void => { onEntered({ ...entered, ...changes }); };
  const [badAddress, badLogin] = [refused?.at === 'address' ? refused.message : null, refused?.at === 'login' ? refused.message : null];
  return (
    <>
      <Step title={t('Baserow: your server')} isShown={isShown} onBack={() => { stop(); onBack(); }} next={{ label: t('Show the databases'), busy, run: submit }}>
        <div className={styles['narrow']}>
          <TextField label={t('Address')} value={address} onChange={(next) => { edit({ address: next }); }} inputMode="url" autoComplete="off" spellCheck={false} maxLength={500}
            // no text: an address.
            placeholder="https://baserow.example.com"
            error={missing.address ?? badAddress} hint={t('The one you see in the browser when Baserow is open.')} />
        </div>
        {signedInAs()?.canManageSettings
          ? <div className={styles['part']}>
              <p className={styles['text']}>{t('A server in your own network has to be allowed once.')}</p>
              <div><Button onClick={() => { setManagesServers(true); }}>{t('Servers in your own network')}</Button></div>
            </div>
          : <p className={styles['text']}>{t('A server in your own network has to be allowed first, by somebody who manages the settings of this installation.')}</p>}
        <Kinds legend={t('How ShareTable gets in')} name="baserow-login" value={kind} kinds={LOGINS} onChange={(next) => { edit({ kind: next }); setTried(false); }} />
        <div className={styles['fields']}>
          {kind === 'token'
            ? <TextField key="token" label={t('Database token')} type="password" value={token} onChange={(next) => { edit({ token: next }); }} autoComplete="off" spellCheck={false} maxLength={500} error={missing.token ?? badLogin} />
            : (
              <>
                <TextField key="email" label={t('Email in Baserow')} value={email} onChange={(next) => { edit({ email: next }); }} inputMode="email" autoComplete="off" spellCheck={false} maxLength={500} error={missing.email} />
                <TextField key="password" label={t('Password in Baserow')} type="password" value={password} onChange={(next) => { edit({ password: next }); }} autoComplete="off" maxLength={1000} error={missing.password ?? badLogin} />
              </>
            )}
          <p className={styles['soft']}>{t('It stays in this window until you start. ShareTable keeps it in memory while it reads, changes nothing in Baserow and never saves it.')}</p>
        </div>
        {busy && <p role="status">{t('The server is being asked. That can take a moment.')}</p>}
        <FormError>{error}</FormError>
      </Step>
      {managesServers && <ImportServersDialog onClose={() => { setManagesServers(false); }} />}
    </>
  );
}
