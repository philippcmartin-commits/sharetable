import { t } from '@sharetable/shared';
import styles from './Join.module.css';

const INSTALLING: readonly (readonly [device: string, ...how: string[]])[] = [
  ['Windows', // no text
    t('Double-click the file, “Install certificate”, “Current user”, “Place all certificates in the following store”, “Trusted root certification authorities”.'),
    t('Its fingerprint is shown by the command “certutil -dump sharetable.crt”, in the last line with “(sha256)”.')],
  ['Mac', // no text
    t('Double-click it and choose the keychain “login”. Open it there, and under “Trust” choose “Always trust”.')],
  ['iPhone, iPad', t('Open the file. In Settings, install the downloaded profile. Then General, About, “Certificate trust settings”: switch it on.')],
  ['Android', // no text
    t('In Settings, search for “CA certificate” and install the file.')],
];
/** How each kind of device installs the certificate. */
export const InstallByHand = () => <dl className={styles['devices']}>{INSTALLING.map(([device, ...how]) => <div key={device}><dt>{device}</dt>{how.map((one) => <dd key={one}>{one}</dd>)}</div>)}</dl>;
/** In groups of four, as devices show it, so that two people can read it to each other. */
export const fingerprintText = (fingerprint: string): string => fingerprint.replace(/[^0-9a-f]/gi, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
export const Fingerprint = ({ of: fingerprint }: { of: string }) => <code className={styles['fingerprint']}>{fingerprintText(fingerprint)}</code>;
