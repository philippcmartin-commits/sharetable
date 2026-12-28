import { hostname, networkInterfaces } from 'node:os';

/** How other devices in the same network call this computer. */
export interface Hosts { names: string[]; addresses: string[] }

/** The same as the authority may sign: addresses that only mean something inside a network. The usual ones of a home or office come first. */
const RANGES = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
const rank = (address: string): number => RANGES.findIndex((range) => range.test(address));

/** Asked every time, because a laptop is somewhere else tomorrow. */
export function hostsNow(name = hostname(), networks = networkInterfaces()): Hosts {
  const plain = name.toLowerCase().replace(/\.local$/, '');
  // A name with other letters can't stand in a certificate as it is. Then there are the addresses.
  const isUsable = /^(?=.{1,63}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(plain) && plain !== 'localhost';
  // Whoever may sign "studio" may sign "bank.studio" too, and that is an ending on the internet. None of those has a digit or "-", apart from "xn--".
  const isOnlyHere = isUsable && /[\d-]/.test(plain) && !plain.startsWith('xn--');
  const addresses = Object.values(networks).flatMap((all) => all ?? []).filter(({ family, internal, address }) => family === 'IPv4' && !internal && rank(address) >= 0).map(({ address }) => address);
  return { names: [...(isOnlyHere ? [plain] : []), ...(isUsable ? [`${plain}.local`] : []), 'localhost'], addresses: [...new Set(addresses)].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)) };
}
