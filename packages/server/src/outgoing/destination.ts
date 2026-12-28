import { lookup } from 'node:dns/promises';
import { isIP, isIPv4 } from 'node:net';
import { Places } from './places.ts';
import { isPublic } from './addresses.ts';
import { OutgoingFailure } from './failure.ts';

/** Every address of a name. */
export type Resolve = (host: string) => Promise<readonly string[]>;
export interface AllowedHost { host: string; port: number }

/** The system looks up names in the few threads that also read files and check passwords, and a slow one keeps its thread. So scripts never get all of them. */
const lookups = new Places(() => 2);
/** One of them for each base, so a base whose names nobody answers for doesn't keep the others waiting. */
const perBase = new Map<string, Places>();
const placesOf = (baseId: string): Places => perBase.get(baseId) ?? perBase.set(baseId, new Places(() => 1)).get(baseId) as Places;
const bySystem: Resolve = async (host) => (await lookup(host, { all: true })).map(({ address }) => address);

/** Names that never lead to the internet. */
const LOCAL_NAMES = ['localhost', 'local', 'internal', 'home.arpa'];
/** Without the brackets of IPv6 and a dot at the end. */
export const hostOf = ({ hostname }: URL): string => hostname.replace(/^\[(.*)\]$/, '$1').replace(/\.$/, '');
export const portOf = ({ protocol, port }: URL): number => (port === '' ? (protocol === 'https:' ? 443 : 80) : Number(port));

const refused = (host: string): never => {
  throw new OutgoingFailure(`“${host}” is this computer, in the local network, or another special address, and scripts can't reach those. An admin can allow single addresses for this base.`, 'refused');
};

/** An address a script asks for, or one a redirect leads to. `from`: what a part of an address continues. */
export function addressIn(text: string, from: string): URL {
  const url = URL.parse(text, from);
  if (!url) throw new OutgoingFailure('This is not a complete address. It has to look like https://example.com/path.');
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new OutgoingFailure('Scripts can only reach addresses that begin with http:// or https://.');
  if (url.username !== '' || url.password !== '') throw new OutgoingFailure('An address must not contain a user or password. Send them in the header “Authorization” instead.');
  // 0x7f.1, 2130706433 and 127.1 all mean 127.0.0.1. Nobody writes that by accident.
  const written = /^\s*[a-z]+:[\\/]*([^\\/?#]*)/i.exec(text)?.[1]?.replace(/:\d*$/, '').replace(/\.$/, '');
  if (written !== undefined && isIPv4(hostOf(url)) && written !== hostOf(url)) throw new OutgoingFailure('Write the address as four numbers with dots, like 203.0.113.7.');
  return url;
}

/** `baseId`: for whom a name is looked up. */
export interface Looking { allowed: readonly AllowedHost[]; /** Left out: the system does it. */ resolve?: Resolve; baseId: string }
/**
 * The one address to connect to. It is checked here and used as it is, so a name that means something else a moment later changes nothing.
 * If one address of a name is special, all of them are refused.
 */
export async function destinationOf(url: URL, { allowed, resolve, baseId }: Looking, signal: AbortSignal): Promise<string> {
  const [host, port] = [hostOf(url), portOf(url)];
  const isAllowed = (name: string): boolean => allowed.some((one) => one.port === port && sameHost(one.host, name));
  if (isIP(host) !== 0) return isAllowed(host) || isPublic(host) ? host : refused(host);
  const isException = isAllowed(host);
  if (!isException && (!host.includes('.') || LOCAL_NAMES.some((name) => host === name || host.endsWith(`.${name}`)))) return refused(host);
  const addresses = await resolved(host, baseId, resolve ?? bySystem, signal);
  if (!isException && !addresses.every((address) => isPublic(address) || isAllowed(address))) return refused(host);
  // Many networks have no way out for IPv6, but hardly one is without IPv4.
  return addresses.find((address) => isIPv4(address)) ?? addresses[0] ?? notFound(host);
}
const notFound = (host: string): never => { throw new OutgoingFailure(`There is no address with the name “${host}”.`); };
async function resolved(host: string, baseId: string, resolve: Resolve, signal: AbortSignal): Promise<readonly string[]> {
  const own = await placesOf(baseId).take(signal);
  const shared = await lookups.take(signal).catch((error: unknown) => { own(); throw error; });
  const release = (): void => { shared(); own(); };
  // The place is only free again when the system is done, also if nobody waits for the answer any more.
  const work = resolve(host).finally(release);
  const stopped = new Promise<never>((_, reject) => { signal.addEventListener('abort', () => { reject(signal.reason as Error); }, { once: true }); });
  stopped.catch(() => undefined);
  const addresses = await Promise.race([work.catch((): readonly string[] => []), stopped]);
  return addresses.length > 0 ? addresses : notFound(host);
}
/** The list can have an address in another way of writing, or a name in capitals. */
function sameHost(listed: string, host: string): boolean {
  const url = URL.parse(`http://${isIP(listed) === 6 ? `[${listed}]` : listed}`);
  return url !== null && hostOf(url) === (isIP(host) === 6 ? hostOf(new URL(`http://[${host}]`)) : host);
}
