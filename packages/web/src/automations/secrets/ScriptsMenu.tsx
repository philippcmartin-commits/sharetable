import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { MenuButton } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { mayOpenAddresses, mayOpenSecrets } from '../../structure/rights.ts';
import { AddressesDialog } from './AddressesDialog.tsx';
import { SecretsDialog } from './SecretsDialog.tsx';

/** What scripts of the whole base share. Nothing for whoever may see neither. */
export function ScriptsMenu({ base }: { base: BaseDescription }) {
  const [open, setOpen] = useState<'secrets' | 'addresses' | null>(null);
  const items: MenuItem[] = [
    ...(mayOpenSecrets(base) ? [{ label: t('Secrets for scripts'), icon: 'lock', onSelect: () => { setOpen('secrets'); } } as const] : []),
    ...(mayOpenAddresses(base) ? [{ label: t('Addresses in your network'), icon: 'shield', onSelect: () => { setOpen('addresses'); } } as const] : []),
  ];
  const close = (): void => { setOpen(null); };
  return (
    <>
      <MenuButton label={t('Scripts of this base')} items={items} />
      {open === 'secrets' && <SecretsDialog base={base} onClose={close} />}
      {open === 'addresses' && <AddressesDialog baseId={base.id} onClose={close} />}
    </>
  );
}
