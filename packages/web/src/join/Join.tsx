import { JOIN_CERTIFICATE, inApp, readJoinLink, t } from '@sharetable/shared';
import type { JoinLink } from '@sharetable/shared';
import { Front } from '../account/Front.tsx';
import { Button } from '../parts/Button.tsx';
import { goTo } from '../state/place.ts';
import { CopyLink } from './CopyLink.tsx';
import { Fingerprint, InstallByHand } from './InstallByHand.tsx';
import styles from './Join.module.css';

/** Somebody opened a link to join in a browser (decision 030). `secret`: all that stands behind its "#". It is read here only, and no request of this page has any of it. */
export default function Join({ secret }: { secret: string }) {
  const text = `${location.origin}/join#${secret}`;
  const link = readJoinLink(text);
  if (!link) {
    return (
      <Front title={t('This link isn’t complete')}>
        <p>{t('A part of it is missing or has changed on the way. Copy it once more, from its beginning to its end, or ask for a new one.')}</p>
        <Button onClick={() => { goTo({ page: 'home' }, { replace: true }); }}>{t('Go to the page to sign in')}</Button>
      </Front>
    );
  }
  const app = <App link={text} isMain={link.fingerprint !== null} />;
  const title = link.invite === null ? t('Open this ShareTable') : t('You are invited to ShareTable');
  if (link.fingerprint === null) return <Front title={title}><GoOn link={link} isMain />{app}</Front>;
  return (
    <Front title={title}>
      <p>{t('The easiest way is the ShareTable app. It checks this link and sets up this computer.')}</p>
      {app}
      <details className={styles['byHand']}>
        <summary>{t('Without the app, for example on a phone')}</summary>
        <p>{t('Did your browser warn you before this page? Then this device doesn’t know the certificate of this ShareTable yet. Don’t enter a password before it is installed.')}</p>
        <ol className={styles['steps']}>
          <li>
            {t('Get the certificate. Best is the file from the person who sent you the link. You can also download it here, if you do the third step carefully.')}
            {' '}<a href={JOIN_CERTIFICATE} download="sharetable.crt">{t('Download the certificate')}</a>
          </li>
          <li>{t('Install it as a trusted root certificate:')}<InstallByHand /></li>
          <li>
            {t('Let the person who sent you the link read their fingerprint to you, for example on the phone. They see it under “Network”. Your device has to show the same one.')}
            {' '}{t('That it stands here proves nothing: a forged page could show any.')}
            <Fingerprint of={link.fingerprint} />
          </li>
          <li>{t('Close the browser and open the link again. If there is no warning any more, go on.')}</li>
        </ol>
        <GoOn link={link} />
      </details>
    </Front>
  );
}
/** A script as the app is can't be handed links there, so a button would do nothing. */
const isMac = /Macintosh/.test(navigator.userAgent);
/** `isMain`: the best way here. */
function App({ link, isMain }: { link: string; isMain: boolean }) {
  return (
    <div className={styles['app']}>
      {!isMac && <a className={isMain ? styles['main'] : styles['plain']} href={inApp(link)}>{t('Open the ShareTable app')}</a>}
      <p className={styles['small']}>
        {isMac
          ? t('On a Mac, copy this link, open the ShareTable app, choose to connect, and paste it there. If you don’t have the app, ask the person who sent you the link for it.')
          : t('It has to be installed on this computer, with Windows, Mac or Linux. If nothing happens, it isn’t: ask the person who sent you the link for it. You can also copy the link and paste it in the app.')}
      </p>
      <CopyLink link={link} name={t('Link to join')} />
    </div>
  );
}
/** To the invite, or to the page to sign in. `replace`, so that "back" doesn't lead to a page with nothing left to do. */
const GoOn = ({ link: { invite }, isMain = false }: { link: JoinLink; isMain?: boolean }) => (
  <Button look={isMain ? 'main' : 'plain'} wide={isMain} onClick={() => { goTo(invite === null ? { page: 'home' } : { page: 'invite', secret: invite }, { replace: true }); }}>{t('Go on in this browser')}</Button>
);
