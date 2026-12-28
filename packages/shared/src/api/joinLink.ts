/**
 * One link with which another computer finds this ShareTable, knows its certificate and accepts an invite (decision 030). Everything but the address stands
 * behind "#", so no server and no log on the way ever sees it.
 */
export interface JoinLink {
  /** Such as `https://studio.local:4343`, without anything behind it. */ origin: string;
  /** SHA-256 of the certificate of the authority, in hex. It comes back as 64 small digits. null: the server has an ordinary certificate. */ fingerprint: string | null;
  /** The secret of an invite. null: only connects. */ invite: string | null;
  /** The same server, if the first address isn't found in this network. */ others: readonly string[];
}

/** Where the door with an own certificate hands out the one of its authority, as PEM and to anybody. Whoever asks compares it with the fingerprint in the link. */
export const JOIN_CERTIFICATE = '/join/certificate';
/** Opens a link in the ShareTable app of this computer. What comes behind the scheme can be made by any website, so the app reads it like something pasted. */
export const inApp = (joinLink: string): string => `sharetable:${joinLink}`;

const VERSION = '1';
const LONGEST = 2000;
const MOST_OTHERS = 5;
const FINGERPRINT = /^[0-9a-f]{64}$/;
const SECRET = /^[A-Za-z0-9_-]{16,200}$/;

/** null: not an address that a ShareTable for others can have. */
function originOf(text: string): string | null {
  if (!URL.canParse(text)) return null;
  const { protocol, origin, username, password } = new URL(text);
  return protocol === 'https:' && username === '' && password === '' ? origin : null;
}

export function writeJoinLink({ origin, fingerprint, invite, others }: JoinLink): string {
  return `${origin}/join#${[VERSION, fingerprint?.replaceAll(':', '').toLowerCase() ?? '', invite ?? '', others.slice(0, MOST_OTHERS).map(encodeURIComponent).join(',')].join('.')}`;
}

/** Whatever somebody pasted, also with spaces or line breaks from a mail around and inside of it. null: not such a link. */
export function readJoinLink(pasted: string): JoinLink | null {
  const text = pasted.replace(/\s/g, '');
  if (text.length > LONGEST || !URL.canParse(text)) return null;
  const { pathname, hash, search } = new URL(text);
  const origin = originOf(text);
  if (!origin || pathname !== '/join' || search !== '') return null;
  // The addresses have points of their own, so they come last.
  const [version, fingerprint = '', invite = '', ...rest] = hash.slice(1).split('.');
  if (version !== VERSION || (fingerprint !== '' && !FINGERPRINT.test(fingerprint)) || (invite !== '' && !SECRET.test(invite))) return null;
  let others: (string | null)[];
  try { others = rest.join('.').split(',').filter((one) => one !== '').map((one) => originOf(decodeURIComponent(one))); } catch { return null; }
  if (others.length > MOST_OTHERS || others.some((one) => one === null)) return null;
  return { origin, fingerprint: fingerprint || null, invite: invite || null, others: others as string[] };
}
