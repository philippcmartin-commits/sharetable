import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';

type Range = readonly [start: string, bits: number];
/** Of the lists of special addresses that IANA keeps: everything that is not a computer somewhere on the internet. */
const SPECIAL_V4: readonly Range[] = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
/**
 * For IPv6 it is the other way round. Only this part is given out to the internet at all, so this computer, the local network, multicast,
 * NAT64 and IPv4 written as IPv6 are outside of it. The second list has what is special inside: Teredo and other protocols, documentation, 6to4.
 */
const GLOBAL_V6: Range = ['2000::', 3];
const SPECIAL_V6: readonly Range[] = [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]];

const numberOf = (address: string): bigint => address.split('.').reduce((sum, part) => sum * 256n + BigInt(part), 0n);
/** The eight groups in one number. null: not an address, or one that only counts on one network card ("%eth0"). */
function longNumberOf(address: string): bigint | null {
  // The parser of URLs knows every way to write one and gives back a single one, without IPv4 in it.
  const [head = '', tail] = URL.parse(`http://[${address}]`)?.hostname.slice(1, -1).split('::') ?? [];
  if (head === '' && tail === undefined) return null;
  const [before, after] = [head, tail ?? ''].map((part) => (part === '' ? [] : part.split(':'))) as [string[], string[]];
  return [...before, ...Array<string>(8 - before.length - after.length).fill('0'), ...after].reduce((sum, group) => sum * 65_536n + BigInt(`0x${group}`), 0n);
}
const isIn = (value: bigint, start: bigint, bits: number, all: number): boolean => value >> BigInt(all - bits) === start >> BigInt(all - bits);
const inV6 = (value: bigint, [start, bits]: Range): boolean => isIn(value, longNumberOf(start) ?? 0n, bits, 128);

/** Every address this computer has now. A new network brings new ones, so it is asked each time. */
const ownAddresses = (): string[] => Object.values(networkInterfaces()).flatMap((all) => all ?? []).map(({ address }) => address);
/**
 * With IPv6 each device at home has an address on the internet, and so has this computer. A connection usually gets 56 bits or more, and
 * everything that begins with them is the same home or office.
 */
const SAME_PLACE_BITS = 56;

/** Whether this is the address of a computer on the internet, and not of this one, the local network or anything else special. */
export function isPublic(address: string, own: readonly string[] = ownAddresses()): boolean {
  if (isIPv4(address)) { const value = numberOf(address); return !SPECIAL_V4.some(([start, bits]) => isIn(value, numberOf(start), bits, 32)) && !own.includes(address); }
  const value = longNumberOf(address);
  if (value === null || !inV6(value, GLOBAL_V6) || SPECIAL_V6.some((range) => inV6(value, range))) return false;
  // Those with a network card at the end ("fe80::1%eth0") are none of the internet.
  if (own.some((one) => { const here = isIPv4(one) || one.includes('%') ? null : longNumberOf(one); return here !== null && inV6(here, GLOBAL_V6) && isIn(value, here, SAME_PLACE_BITS, 128); })) return false;
  // ISATAP: the last part holds an IPv4 address, and the way leads there.
  const marker = (value >> 32n) & 0xffff_ffffn;
  return marker !== 0x5efen && marker !== 0x0200_5efen;
}
