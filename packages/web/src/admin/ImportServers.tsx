import { useState } from 'react';
import { t } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { AddressList } from '../automations/secrets/AddressList.tsx';
import { addressText } from '../automations/secrets/addresses.ts';
import type { Address } from '../automations/secrets/addresses.ts';
import { useAddressList } from '../automations/secrets/useAddressList.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Sure } from '../parts/Sure.tsx';
import styles from './Settings.module.css';

const SOURCE = {
  key: 'import-addresses', read: () => call('listImportAddresses'), write: (addresses: Address[]) => call('setImportAddresses', { body: { addresses } }),
  added: (address: string) => t('Bases can now be moved in from {address}.', { address }),
};
const useServers = () => {
  const list = useAddressList(SOURCE, true);
  const [removing, setRemoving] = useState<Address | null>(null);
  const sure = removing && (
    <Sure title={t('Remove {name}?', { name: addressText(removing) })}
      text={t('Nobody can move a base in from there any more. Bases that came from it stay.')}
      onClose={() => { setRemoving(null); }} onYes={() => list.remove(removing)} />
  );
  const inside = (
    <>
      <p className={styles['small']}>{t('Whoever moves in a database from Baserow enters the address of its server. Servers in your own network are closed to this, except for those in this list.')}</p>
      <AddressList list={list} empty={t('No server in the network is open to imports.')} button={t('Open it to imports')} example={[t('baserow.example or 192.168.1.30'), '443']} onRemove={setRemoving}
        danger={t('Everybody who may make a base in any workspace can then have this installation ask that server. Only add one that really is Baserow: its answers can end up in a base.')} />
    </>
  );
  return { submit: list.submit, inside, sure };
};

/** Servers in the own network that an import may read. A part of the settings, with a form of its own. */
export function ImportServers() {
  const { submit, inside, sure } = useServers();
  return (
    <>
      <form className={styles['group']} aria-label={t('Moving bases in')} noValidate onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <h3>{t('Servers in your own network for moving bases in')}</h3>
        {inside}
      </form>
      {sure}
    </>
  );
}
/** The same for somebody who is just moving a base, so that they don't lose their place. */
export function ImportServersDialog({ onClose }: { onClose: () => void }) {
  const { submit, inside, sure } = useServers();
  return (
    <>
      <Dialog title={t('Servers in your own network')} size="l" onClose={onClose} onSubmit={submit} actions={<Button onClick={onClose}>{t('Close')}</Button>}>{inside}</Dialog>
      {sure}
    </>
  );
}
