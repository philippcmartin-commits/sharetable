import { useState } from 'react';
import { locale, t } from '@sharetable/shared';
import type { NetworkAnswer } from '@sharetable/shared';
import { Button, IconButton } from '../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../parts/copyText.ts';
import { QrCode } from '../parts/QrCode.tsx';
import { Sure } from '../parts/Sure.tsx';
import { say } from '../parts/Toasts.tsx';
import { CopyLink } from '../join/CopyLink.tsx';
import { Fingerprint, InstallByHand } from '../join/InstallByHand.tsx';
import { PROBLEMS } from './networkForm.ts';
import styles from './Network.module.css';

/** What is open now: the addresses for others, and the certificate that their devices need. */
export function NetworkOpen({ now: { network, addresses, problem, authority, joinLink }, settled, onNewCertificate }: { now: NetworkAnswer; settled: boolean; onNewCertificate: (port: number) => Promise<void> }) {
  const [isAsking, setAsking] = useState(false);
  const [best] = addresses;
  const copy = (text: string, place: Element | null): void => { void copyText(text, place).then((done) => { say(done ? t('Copied.') : COPY_BY_HAND, { bad: !done }); }); };
  return (
    <>
      <p role="status" className={problem ? styles['problem'] : styles['small']}>{problem ? PROBLEMS[problem] : settled ? '' : network.kind === 'off' ? t('Closing') : t('Opening')}</p>
      {best !== undefined && (
        <section className={styles['group']} aria-label={t('Addresses for others')}>
          <h3>{t('Addresses for others')}</h3>
          <div className={styles['reach']}>
            <ul className={styles['addresses']}>
              {addresses.map((address) => (
                <li key={address}><code>{address}</code><IconButton icon="copy" label={t('Copy {name}', { name: address })} onClick={(event) => { copy(address, event.currentTarget.previousElementSibling); }} /></li>
              ))}
            </ul>
            <div className={styles['qr']}><QrCode text={best} label={t('QR code for {name}', { name: best })} otherwise={t('The address is too long for a QR code.')} /></div>
          </div>
          <p className={styles['small']}>{t('A device that scans the code opens the first address.')}</p>
        </section>
      )}
      {settled && joinLink !== null && (
        <section className={styles['group']} aria-label={t('Link to join')}>
          <h3>{t('Link to join')}</h3>
          {network.kind === 'certificate' ? (
            <p>{t('For another computer: opened in the ShareTable app, it checks and installs the certificate by itself.')} {t('So pass it on in a way you trust, because whoever changes it on the way can send others somewhere else.')}</p>
          ) : <p>{t('For another computer: it opens this ShareTable in the app or in a browser.')}</p>}
          <CopyLink link={joinLink} name={t('Link to join')} />
          <p className={styles['small']}>{t('It is for a computer and not for a person. Somebody without an account needs an invite, and its link does the same.')}</p>
        </section>
      )}
      {network.kind === 'certificate' && authority && (
        <section className={styles['group']} aria-label={t('Certificate for other devices')}>
          <h3>{t('Certificate for other devices')}</h3>
          <ol className={styles['steps']}>
            <li>{t('Download it here and bring it to the other device, for example with a USB stick or by email to yourself.')}</li>
            <li>{t('Install it there as a trusted root certificate.')}</li>
            <li>{t('Compare the fingerprint that the device shows with the one below.')}</li>
          </ol>
          <InstallByHand />
          <Fingerprint of={authority.fingerprint} />
          <p className={styles['small']}>
            {t('Until it is installed, browsers warn, and they are right. It can only vouch for this computer. Valid until {day}.', {
              day: new Date(authority.validUntil).toLocaleDateString(locale(), { dateStyle: 'long' }),
            })}
          </p>
          <div className={styles['actions']}>
            <Button icon="download" onClick={() => { download(authority.certificate); }}>{t('Download the certificate')}</Button>
            <Button onClick={() => { setAsking(true); }}>{t('Make a new one')}</Button>
          </div>
        </section>
      )}
      {isAsking && network.kind === 'certificate' && (
        <Sure title={t('Make a new certificate?')} button={t('Make a new one')} text={t('Every device has to install the new one before it can open ShareTable again. The old one stops counting at once.')}
          onYes={() => onNewCertificate(network.port)} onClose={() => { setAsking(false); }} />
      )}
    </>
  );
}
function download(certificate: string): void {
  const url = URL.createObjectURL(new Blob([certificate], { type: 'application/x-x509-ca-cert' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'sharetable.crt';
  link.click();
  setTimeout(() => { URL.revokeObjectURL(url); }, 10_000);
}
