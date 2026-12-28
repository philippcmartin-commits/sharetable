import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Sure } from '../../parts/Sure.tsx';
import { signedInAs } from '../../state/session.ts';
import { AddressList } from './AddressList.tsx';
import { addressText } from './addresses.ts';
import type { Address } from './addresses.ts';
import { useAddressList } from './useAddressList.ts';
import styles from './Secrets.module.css';

/** Devices in the local network that scripts of this base may reach. Whoever writes scripts sees the list; whoever manages the settings of the installation changes it, with their password. */
export function AddressesDialog({ baseId, onClose }: { baseId: Id<'base'>; onClose: () => void }) {
  const params = { baseId };
  const list = useAddressList({
    key: `addresses-${baseId}`, read: () => call('listAllowedAddresses', { params }), write: (addresses) => call('setAllowedAddresses', { params, body: { addresses } }),
    added: (address) => t('Scripts of this base can now reach {address}.', { address }),
  }, signedInAs()?.canManageSettings === true);
  const [removing, setRemoving] = useState<Address | null>(null);
  // Beside each other and not inside, see SecretsDialog.
  return (
    <>
      <Dialog title={t('Addresses in your network')} size="l" onClose={onClose} onSubmit={list.submit} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
        <p className={styles['note']}>
          {t('Scripts can fetch from every public address on the internet. The computer that ShareTable runs on and the devices in its network are closed to them, except for the addresses in this list. It only counts for this base.')}
        </p>
        <AddressList list={list} empty={t('Nothing in the network is open to scripts of this base.')} button={t('Open it to scripts')} example={['printer.example or 192.168.1.20', '443']} onRemove={setRemoving}
          danger={t('Everybody who may write scripts in this base can then use this device over the network: read what it shows, and change what it lets others change.')} />
      </Dialog>
      {removing && <Sure title={t('Remove {name}?', { name: addressText(removing) })} text={t('Scripts of this base can\'t reach it any more. Those that try will fail.')}
        onClose={() => { setRemoving(null); }} onYes={() => list.remove(removing)} />}
    </>
  );
}
