import { lazy, Suspense, useEffect, useState } from 'react';
import { t } from '@toastable/shared';
import { ConfirmPassword } from '../account/ConfirmPassword.tsx';
import { AcceptInvite, ResetPassword, Setup } from '../account/NewAccount.tsx';
import { NeedsApp } from '../account/NeedsApp.tsx';
import { NothingKept } from '../account/NothingKept.tsx';
import { SignIn } from '../account/SignIn.tsx';
import { SignInAgain } from '../account/SignInAgain.tsx';
import { Front } from '../account/Front.tsx';
import { Button } from '../parts/Button.tsx';
import { Loading } from '../parts/Loading.tsx';
import { Toasts } from '../parts/Toasts.tsx';
import { macMenuKey } from '../parts/macMenuKey.ts';
import { FaultBoundary } from '../reports/FaultBoundary.tsx';
import { Returned } from '../sso/Returned.tsx';
import { goTo, usePlace } from '../state/place.ts';
import { followBrowser, loadSession, useSession } from '../state/session.ts';
import { signInNote } from '../state/signInNote.ts';
import { mayRemember } from '../state/storage.ts';
import { hearTabs } from '../state/tabs.ts';
import { OpenAnyway } from './OpenAnyway.tsx';
import { Shell } from './Shell.tsx';
import styles from './App.module.css';

const Join = lazy(() => import('../join/Join.tsx'));

export default function App() { return mayRemember() ? <FaultBoundary><Everything /></FaultBoundary> : <NothingKept />; }
function Everything() {
  const session = useSession();
  const place = usePlace();
  // About one sign-in, so it is gone after it.
  const [note, setNote] = useState(signInNote.read);
  useEffect(() => { void loadSession(); return followBrowser(hearTabs); }, []);
  useEffect(macMenuKey, []);
  useEffect(() => { if (session.state === 'signedIn') { signInNote.remove(); setNote(''); } }, [session.state]);
  const onReset = (): void => { const saved = t('Your new password is saved. Sign in with it.'); signInNote.leave(saved); setNote(saved); };
  // These links work whoever is signed in.
  const isForAnyone = place.page === 'invite' || place.page === 'reset' || place.page === 'join' || place.page === 'sso';
  const isCovered = session.state === 'ended' && !isForAnyone;
  return (
    <>
      <div className={styles['page']} hidden={isCovered}><Screen note={note} onReset={onReset} /><ConfirmPassword /><OpenAnyway /><Toasts /></div>
      {isCovered && <SignInAgain user={session.info.user} note={note} />}
    </>
  );
}
function Screen({ note, onReset }: { note: string; onReset: () => void }) {
  const session = useSession();
  const place = usePlace();
  // A newer link in the same tab changes only what is behind the "#", so without the key the old code would stay.
  if (place.page === 'invite') return <AcceptInvite key={place.secret} secret={place.secret} />;
  if (place.page === 'reset') return <ResetPassword key={place.secret} secret={place.secret} onDone={() => { onReset(); goTo({ page: 'home' }, { replace: true }); void loadSession(); }} />;
  if (place.page === 'join') return <Suspense fallback={<Loading />}><Join secret={place.secret} /></Suspense>;
  if (place.page === 'sso') return <Returned />;
  switch (session.state) {
    case 'loading': return <Loading />;
    case 'offline': return <Front title={t('Toastable can\'t be reached')}><p>{session.message}</p><Button onClick={() => { void loadSession(); }}>{t('Try again')}</Button></Front>;
    case 'setup': {
      const { secret, purpose } = place.page === 'setup' || place.page === 'firstSteps' ? place : { secret: '', purpose: null };
      return <Setup key={secret} secret={secret} purpose={purpose} />;
    }
    case 'signedOut': return <SignIn note={note} />;
    case 'signedIn': case 'ended':
      if (session.info.mustSetUpTotp) return <NeedsApp key={session.info.user.id} />;
      return <Shell key={session.info.user.id} info={session.info} isCovered={session.state === 'ended'} />;
  }
}
