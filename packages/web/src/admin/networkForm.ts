import { t } from '@sharetable/shared';
import type { Network, NetworkAnswer, NetworkInput } from '@sharetable/shared';

export interface NetworkForm { kind: Network['kind']; port: string; address: string; /** Empty: on this computer. */ from: string; /** Other programs before that one. */ before: string }
/** Not the port of this computer, which is always 4300 unless somebody chose another one. */
export const USUAL_PORT = '4343';

export const formOf = (network: Network): NetworkForm => ({
  kind: network.kind, port: network.kind === 'off' ? USUAL_PORT : String(network.port),
  address: network.kind === 'proxy' ? network.address : '', from: network.kind === 'proxy' ? network.from ?? '' : '', before: network.kind === 'proxy' ? network.before ?? '' : '',
});
/** What is sent. null: something is still missing. */
export function inputOf({ kind, port, address, from, before }: NetworkForm): NetworkInput | null {
  if (kind === 'off') return { kind };
  const number = Number(port);
  if (!Number.isInteger(number) || number < 1 || number > 65_535) return null;
  if (kind === 'certificate') return { kind, port: number, newAuthority: false };
  return address.trim() ? { kind, port: number, address: address.trim(), from: from.trim() || null, before: before.trim() || null } : null;
}
export const isChanged = (form: NetworkForm, network: Network): boolean => {
  const before = formOf(network);
  if (form.kind !== before.kind) return true;
  if (form.kind === 'off') return false;
  return form.port !== before.port || (form.kind === 'proxy' && (form.address.trim() !== before.address || form.from.trim() !== before.from || form.before.trim() !== before.before));
};
/** The door opens, changes or closes a moment after the answer. Until then the addresses are those from before. */
export function isSettled({ network, addresses, problem }: NetworkAnswer): boolean {
  if (network.kind === 'off') return addresses.length === 0;
  if (problem !== null) return true;
  return network.kind === 'proxy' ? addresses.includes(network.address) : addresses.length > 0 && addresses.every((address) => Number(new URL(address).port || 443) === network.port);
}

export const PROBLEMS: Record<NonNullable<NetworkAnswer['problem']>, string> = {
  portUsed: t('Another program on this computer uses this port. Choose another one.'),
  notOpened: t('It could not be opened. The file logs/server.log in the data folder says why. ShareTable tries again every minute.'),
  notValid: t('The certificate isn’t valid today, so no device accepts it. Look at the clock of this computer first. If it is right, make a new certificate.'),
  changed: t('This computer has a new name, which the certificate doesn’t cover. The addresses below still work. For the new name, make a new certificate.'),
};
