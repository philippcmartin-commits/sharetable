import type { AllowedAddresses } from '@sharetable/shared';
import { setAllowedAddressesSchema } from '@sharetable/shared';
import { plainHost } from '../data/automations/allowedAddresses.ts';
import type { Accounts } from './context.ts';

type Addresses = AllowedAddresses['addresses'];
/** Kept beside the settings of the installation. */
const KEY = 'import.addresses';

/** Servers in the own network that an import may read. All others there are refused. A stored value that is not valid any more counts as none. */
export function importAddresses({ data }: Pick<Accounts, 'data'>): Addresses {
  const parsed = setAllowedAddressesSchema.shape.addresses.safeParse(data.installation.settings().get(KEY));
  return parsed.success ? parsed.data : [];
}
/** Replaces the whole list. `changed` is told inside the transaction, for the audit log. */
export function setImportAddresses(context: Pick<Accounts, 'data'>, wanted: Addresses, changed: (before: Addresses, after: Addresses) => void): Addresses {
  const hosts = new Map(wanted.map(({ host, port }, index) => { const one = { host: plainHost(host, index), port }; return [`${one.host} ${port}`, one]; }));
  const after = [...hosts.values()].sort((a, b) => a.host.localeCompare(b.host) || a.port - b.port);
  context.data.transaction(() => {
    changed(importAddresses(context), after);
    context.data.installation.setSetting(KEY, after);
  });
  return after;
}
