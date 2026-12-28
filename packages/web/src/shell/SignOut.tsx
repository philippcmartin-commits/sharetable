import { t } from '@sharetable/shared';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { isPageHeld } from '../state/leaving.ts';
import { signOut } from '../state/session.ts';
import { createStore, useStore } from '../state/store.ts';

const isAsking = createStore(false);
/** Until the server has said so, the person is still signed in, and the page doesn't pretend otherwise. */
const leave = (): void => {
  signOut().catch(() => { say(t('You are still signed in. Try again.'), { bad: true, topic: 'sign out', action: { label: t('Sign out'), run: leave } }); });
};
/** After signing out nothing is kept, so what isn't saved is asked about first. */
export const askSignOut = (): void => { if (isPageHeld()) isAsking.set(true); else leave(); };

export function SignOut() {
  const close = (): void => { isAsking.set(false); };
  return useStore(isAsking) && (
    <Sure title={t('Sign out')} text={t('Something you wrote is not saved yet. If you sign out now, it is lost.')} button={t('Sign out all the same')} onClose={close} onYes={() => { leave(); return Promise.resolve(); }} />
  );
}
