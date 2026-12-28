import type { ScriptCalls } from '@sharetable/shared';
import { FetchFailure } from './failure.ts';

type HeaderList = ScriptCalls['fetch']['ask']['headers'];
/** By name in lower case. */
type SentHeaders = Map<string, string>;

/** These steer the connection, which belongs to the server. */
const NOT_ALLOWED = new Set(['host', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'expect', 'via', 'proxy-connection', 'http2-settings']);
/** The server sets these itself. Copied from another program they do no harm, so they are only left out. */
const LEFT_OUT = new Set(['content-length', 'connection', 'keep-alive', 'accept-encoding']);
const MOST = 64_000;

export function headersFrom(list: HeaderList): SentHeaders {
  const headers: SentHeaders = new Map([['accept', '*/*'], ['user-agent', 'ShareTable']]);
  const own = new Set<string>();
  let size = 0;
  for (const [given, text] of list) {
    const name = given.toLowerCase();
    const value = text.trim();
    if (!/^[!#$%&'*+.^_`|~\w-]+$/.test(name)) throw new FetchFailure('A header has a name that is not possible. Use letters, digits and hyphens.');
    if (/[^\t\x20-\x7e\x80-\xff]/.test(value)) throw new FetchFailure(`The header “${name}” has a line break or a character that is not possible there.`);
    if (NOT_ALLOWED.has(name)) throw new FetchFailure(`Scripts can't set the header “${name}”. Leave it out.`);
    if (LEFT_OUT.has(name)) continue;
    size += name.length + value.length;
    if (size > MOST) throw new FetchFailure('The headers of this request are too long.');
    headers.set(name, own.has(name) ? `${headers.get(name)}${name === 'cookie' ? '; ' : ', '}${value}` : value);
    own.add(name);
  }
  return headers;
}

const withoutAll = (headers: ReadonlyMap<string, string>, names: readonly string[]): SentHeaders => new Map([...headers].filter(([name]) => !names.includes(name)));
/** What says nothing about the sender. */
const FOR_ANYONE = new Set(['accept', 'accept-language', 'user-agent', 'content-type', 'content-encoding', 'content-language', 'content-location', 'range', 'cache-control']);
/** A password for one server is none of the business of another, and it can stand in a header with any name, such as “X-Api-Key”. */
export const forOtherOrigin = (headers: ReadonlyMap<string, string>): SentHeaders => new Map([...headers].filter(([name]) => FOR_ANYONE.has(name)));
/** When a redirect turns the request into one without a body. */
export const withoutBody = (headers: ReadonlyMap<string, string>): SentHeaders => withoutAll(headers, ['content-type', 'content-encoding', 'content-language', 'content-location']);
