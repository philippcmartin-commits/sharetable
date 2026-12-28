import { t } from '@sharetable/shared';
import type { SsoOffer } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Loading } from '../parts/Loading.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { InviteWith } from '../sso/SignInWith.tsx';
import { goTo } from '../state/place.ts';
import { changeAccount, sessionBegun, useSession } from '../state/session.ts';
import { Front } from './Front.tsx';
import { SignInForm } from './SignIn.tsx';

/** For an invite whose address has an account by now. Whoever holds the link has to be this person, and says that they want it: opening a link alone changes nothing. */
export function InviteForAccount({ secret, email, to, offer }: { secret: string; email: string; to: string | null; offer: SsoOffer | null }) {
  const session = useSession();
  const { busy, submit, error } = useSubmit(async () => { await call('takeInvite', { body: { secret } }); goTo({ page: 'home' }, { replace: true }); await sessionBegun(); });
  const leaving = useSubmit(() => changeAccount(null));
  const title = to === null ? t('You are invited') : t('You are invited to “{name}”', { name: to });
  if (session.state === 'loading') return <Loading />;
  if (session.state !== 'signedIn') {
    return (
      <Front title={title} below={t('This address has an account already. Sign in, and the invite counts for it.')}>
        <SignInForm email={email} />
        <InviteWith offer={offer} secret={secret} name={email.slice(0, 120)} />
      </Front>
    );
  }
  const mine = session.info.user.email;
  if (mine !== email) {
    return (
      <Front title={title}>
        <p>{t('This invite is for {email}, and you are signed in as {mine}.', { email, mine })}</p>
        <FormError>{leaving.error}</FormError>
        <Button look="main" wide busy={leaving.busy} onClick={leaving.submit}>{t('Sign in with the other account')}</Button>
      </Front>
    );
  }
  return (
    <Front title={title}>
      <p>{t('You are signed in as {email}. You get what the invite gives, and nothing that you have is lost.', { email })}</p>
      <FormError>{error}</FormError>
      <Button look="main" wide busy={busy} onClick={submit}>{t('Accept the invite')}</Button>
    </Front>
  );
}
