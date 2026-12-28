import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { getCACertificates } from 'node:tls';
import { JOIN_CERTIFICATE } from '../../../shared/src/api/joinLink.ts';
import type { JoinLink } from '../../../shared/src/api/joinLink.ts';
import { askServer } from './ask.ts';
import { judgeAuthority } from './authority.ts';

/** Answers everybody, and only a ShareTable answers like this. */
const IS_SHARETABLE = '/api/v1/setup';

/** What stands behind a link, found out before anything of this computer is changed. */
export interface Found {
  /** The address that answered, and the others of the same server. */ origin: string; others: string[];
  /** Has to be installed. null: the server has an ordinary certificate. */ authority: Authority | null;
}
interface Authority { /** Exactly the certificate whose fingerprint is in the link. */ pem: string; /** SHA-256 in 64 small digits. */ fingerprint: string; name: string; names: readonly string[] }
/**
 * `notFound`: nobody answers. `otherCertificate`: somebody does, but with another certificate than the link says. `notAllowed`: the right one, and it could vouch for more than
 * it should. `notTrusted`: the certificate of the server doesn't fit. `noShareTable`: something else answers.
 */
export type Failure = 'notFound' | 'otherCertificate' | 'notAllowed' | 'notTrusted' | 'noShareTable';
/** Worse news first, when several addresses fail in different ways. */
const TELLING: readonly Failure[] = ['notAllowed', 'otherCertificate', 'notTrusted', 'noShareTable', 'notFound'];

export interface Options { now?: () => Date; answerMs?: number; ownNetworks?: readonly string[] }

/** Tries the addresses of the link one after the other. Until the fingerprint was compared nothing is sent but the request for the certificate itself. */
export async function findServer(link: JoinLink, options: Options = {}): Promise<Found | Failure> {
  const origins = [...new Set([link.origin, ...link.others])];
  const failures: Failure[] = [];
  for (const origin of origins) {
    const authority = link.fingerprint === null ? null : await authorityAt(origin, link.fingerprint, options);
    const failure = typeof authority === 'string' ? authority : await isShareTable(origin, authority?.pem ?? null, options);
    if (typeof authority !== 'string' && failure === null) return { origin, others: origins.filter((one) => one !== origin), authority };
    if (failure) failures.push(failure);
  }
  return worst(failures);
}
const worst = (failures: readonly Failure[]): Failure => TELLING.find((one) => failures.includes(one)) ?? 'notFound';

/** For one that this computer knows already: the address at which it answers today. */
export async function reachServer({ origin, others, authority }: Pick<Found, 'origin' | 'others'> & { authority: string | null }, options: Options = {}): Promise<{ origin: string } | Failure> {
  const failures: Failure[] = [];
  for (const one of [origin, ...others]) {
    const failure = await isShareTable(one, authority, options);
    if (failure === null) return { origin: one };
    failures.push(failure);
  }
  return worst(failures);
}

async function authorityAt(origin: string, fingerprint: string, { now = () => new Date(), ownNetworks = networksHere(), ...limits }: Options): Promise<Authority | Failure> {
  const answer = await askServer(origin, JOIN_CERTIFICATE, null, limits);
  if (answer.is !== 'answer') return 'notFound';
  if (answer.status !== 200) return 'noShareTable';
  let certificate: X509Certificate;
  try { certificate = new X509Certificate(answer.text); } catch { return 'noShareTable'; }
  const found = certificate.fingerprint256.replaceAll(':', '').toLowerCase();
  if (found !== fingerprint) return 'otherCertificate';
  // What is handed on is written new from the bytes that were compared, so nothing that stood around it comes along.
  try { return { ...judgeAuthority(certificate, now(), ownNetworks), pem: certificate.toString(), fingerprint: found }; } catch { return 'notAllowed'; }
}
async function isShareTable(origin: string, authority: string | null, { answerMs }: Options): Promise<Failure | null> {
  // An authority of a company may only be known to the system.
  const authorities = authority ?? [...getCACertificates('default'), ...getCACertificates('system')].join('\n');
  const answer = await askServer(origin, IS_SHARETABLE, authorities, answerMs === undefined ? {} : { answerMs });
  if (answer.is !== 'answer') return answer.is === 'notReached' ? 'notFound' : 'notTrusted';
  try { return answer.status === 200 && typeof (JSON.parse(answer.text) as { needed?: unknown } | null)?.needed === 'boolean' ? null : 'noShareTable'; } catch { return 'noShareTable'; }
}

/** The names of the network that this computer belongs to, as in a company. An authority that could speak for all of it is refused. */
function networksHere(): string[] {
  const names = [process.env['USERDNSDOMAIN'] ?? ''];
  if (process.platform !== 'win32') try { names.push(...[...readFileSync('/etc/resolv.conf', 'utf8').matchAll(/^(?:search|domain)\s+(.*)$/gm)].flatMap(([, all = '']) => all.split(/\s+/))); } catch { /* There is none. */ }
  return names.map((name) => name.trim().toLowerCase().replace(/\.$/, '')).filter((name) => name !== '');
}
