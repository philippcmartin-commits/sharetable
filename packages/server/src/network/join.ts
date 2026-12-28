import { THIS_COMPUTER, writeJoinLink } from '@sharetable/shared';
import type { NetworkAnswer, Reach } from '@sharetable/shared';

type Now = Pick<NetworkAnswer, 'network' | 'addresses' | 'problem' | 'authority'>;

/** An address that means another computer on every computer. */
function isOnlyHere(address: string): boolean {
  const name = new URL(address).hostname.replace(/^\[|\]$/g, '');
  return THIS_COMPUTER.has(name) || name.endsWith('.localhost') || name.startsWith('127.');
}
const othersOf = ({ network, addresses }: Now): string[] => (network.kind === 'off' ? [] : addresses.filter((address) => !isOnlyHere(address)));
/** Behind a proxy the certificate is an ordinary one, and nothing has to be installed. */
const fingerprintIn = ({ network, authority }: Now): string | null => (network.kind === 'certificate' ? authority?.fingerprint ?? null : null);

/** The address at which others find this server now. null: nobody can come from another computer. */
export function reachOf(now: Now): Reach | null {
  const [origin] = othersOf(now);
  return origin === undefined || now.problem === 'notValid' ? null : { origin, needsCertificate: fingerprintIn(now) !== null };
}
/** The link that brings another computer here (decision 030). `invite`: its secret. null: nobody would get through now, so there is no link. */
export function joinLinkOf(now: Now, invite: string | null): string | null {
  const [origin, ...others] = othersOf(now);
  // No device accepts a certificate that isn't valid today.
  if (origin === undefined || now.problem === 'notValid') return null;
  return writeJoinLink({ origin, fingerprint: fingerprintIn(now), invite, others });
}

/**
 * The same for a mail. It begins with the address that an admin has entered (decision 028). Those that the server has found out only come along with a
 * fingerprint, so that nobody else can answer there.
 */
export function mailedInviteLink(entered: string, now: Now, secret: string): { link: string; isOnlyHere: boolean } {
  const { origin } = new URL(entered);
  if (isOnlyHere(origin)) return { link: `${origin}/invite#${secret}`, isOnlyHere: true };
  const fingerprint = fingerprintIn(now);
  return { link: writeJoinLink({ origin, fingerprint, invite: secret, others: fingerprint === null ? [] : othersOf(now).filter((one) => one !== origin) }), isOnlyHere: false };
}
