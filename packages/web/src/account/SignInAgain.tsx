import { useId } from 'react';
import { t } from '@sharetable/shared';
import type { SessionInfo } from '@sharetable/shared';
import mark from '../look/mark.svg';
import { Button } from '../parts/Button.tsx';
import { useModal } from '../parts/useModal.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { SignInElsewhere } from '../sso/SignInWith.tsx';
import { isPageHeld } from '../state/leaving.ts';
import { changeAccount, endedText } from '../state/session.ts';
import { SignInForm } from './SignIn.tsx';
import styles from './Front.module.css';

/**
 * Lies over the page of somebody whose session has ended by itself. The page is still there, for the same person only, so this is a window of its own:
 * nothing behind it can be seen, reached or read out, and Escape doesn't close it.
 */
export function SignInAgain({ user, note }: { user: SessionInfo['user']; note: string }) {
  const { ref, events } = useModal(() => {}, (dialog) => { dialog.querySelector<HTMLElement>('input[type="password"]')?.focus(); });
  const { busy, submit } = useSubmit(() => changeAccount());
  const id = useId();
  return (
    <dialog ref={ref} aria-labelledby={id} className={styles['cover']} {...events}>
      <div className={styles['front']}>
        <div className={styles['card']}>
          <img src={mark} alt="" width="36" height="36" />
          <h1 id={id}>{t('Sign in again, {name}', { name: user.name })}</h1>
          <p role="status">{note || endedText()}{isPageHeld() && ` ${t('What you wrote is still there.')}`}</p>
          <SignInForm email={user.email} />
          <SignInElsewhere />
          <Button busy={busy} onClick={submit}>{t('Use another account')}</Button>
          {isPageHeld() && <p className={styles['small']}>{t('With another account, what {name} wrote and did not save is lost.', { name: user.name })}</p>}
        </div>
      </div>
    </dialog>
  );
}
