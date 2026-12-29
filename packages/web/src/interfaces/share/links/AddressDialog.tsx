import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import type { Reach } from '@toastable/shared';
import { ClosedNote } from '../../../admin/ClosedNote.tsx';
import { CopyLink } from '../../../join/CopyLink.tsx';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { addressOf } from './linkWords.ts';
import styles from './Links.module.css';

/** The address, this once: the server keeps only a fingerprint of it. */
export function AddressDialog({ secret, hasPassword, reach, children, onClose }: { secret: string; hasPassword: boolean; reach: Reach | null; children?: ReactNode; onClose: () => void }) {
  return (
    <Dialog title={t('The link is ready')} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
      <p>{t('Copy it now. It is shown only this once. If it gets lost, make a new link and delete this one.')}</p>
      <CopyLink link={addressOf(reach?.origin ?? location.origin, secret)} name={t('Address to look at the interface')} />
      {children}
      {hasPassword && <p>{t('It asks for the password. Send that in another way.')}</p>}
      {reach === null && <ClosedNote>{t('Until then a link works only on this computer.')}</ClosedNote>}
      {reach?.needsCertificate && <p className={styles['notice']}>
        {t('This Toastable made its certificate itself. Browsers on computers that haven\'t joined it warn before they open the link. For people outside it needs an address of its own on the internet.')}</p>}
    </Dialog>
  );
}
