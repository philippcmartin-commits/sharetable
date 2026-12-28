import { useState } from 'react';
import { t } from '@sharetable/shared';
import { Loading } from '../parts/Loading.tsx';
import { Ties } from '../sso/Ties.tsx';
import { useSession } from '../state/session.ts';
import { LanguageSection } from './LanguageChoice.tsx';
import { Notifications } from './Notifications.tsx';
import { PasswordSection } from './PasswordSection.tsx';
import { SecondFactor } from './SecondFactor.tsx';
import { Sessions } from './Sessions.tsx';
import { Tokens } from './Tokens.tsx';
import styles from './Account.module.css';

/** The own account: language, password, second factor, sessions and API tokens. */
export default function Account() {
  const session = useSession();
  const [version, setVersion] = useState(0);
  if (session.state !== 'signedIn') return <Loading />;
  const changed = (): void => { setVersion((now) => now + 1); };
  return (
    <div className={styles['account']}>
      <header className={styles['header']}>
        <h1>{t('Your account')}</h1>
        <p>{session.info.user.name} <span>{session.info.user.email}</span></p>
      </header>
      <LanguageSection chosen={session.info.user.language} />
      <PasswordSection onChanged={changed} />
      <SecondFactor info={session.info} onChanged={changed} />
      <Ties onChanged={changed} />
      <Notifications />
      <Sessions key={`sessions-${version}`} />
      <Tokens key={`tokens-${version}`} />
    </div>
  );
}
