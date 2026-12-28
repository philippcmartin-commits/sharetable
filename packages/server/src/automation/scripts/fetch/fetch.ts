import type { IncomingMessage } from 'node:http';
import { SCRIPT_MOST } from '@sharetable/shared';
import type { ScriptCalls, ScriptLimits } from '@sharetable/shared';
import { addressIn, destinationOf, hostOf } from '../../../outgoing/destination.ts';
import type { Looking } from '../../../outgoing/destination.ts';
import { OutgoingFailure } from '../../../outgoing/failure.ts';
import { FetchFailure } from './failure.ts';
import { forOtherOrigin, headersFrom, withoutBody } from './headers.ts';
import { ownFile } from './ownFiles.ts';
import type { OwnFiles } from './ownFiles.ts';
import { send } from '../../../outgoing/request.ts';
import type { Sending } from '../../../outgoing/request.ts';
import { bodyOf } from '../../../outgoing/unpack.ts';

type Ask = ScriptCalls['fetch']['ask'];
type Answer = ScriptCalls['fetch']['answer'];
export type Fetch = (ask: Ask, signal: AbortSignal) => Promise<Answer>;
export interface FetchOptions extends OwnFiles, Looking {
  limits: Pick<ScriptLimits, 'fetches' | 'fetchSeconds'>;
  /** Left out: the certificates that come with Node. */ ca?: string;
}
const REDIRECTS: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);
const MOST_REDIRECTS = 10;

/** `fetch` for one script. Counts how often it is used. */
export function fetcher(options: FetchOptions): Fetch {
  const { limits: { fetches, fetchSeconds } } = options;
  let used = 0;
  return async (ask, signal) => {
    used += 1;
    if (used > fetches) throw new FetchFailure(`A script can use “fetch” ${fetches} times in one run. An admin can allow more in the settings.`);
    const late = AbortSignal.timeout(fetchSeconds * 1000);
    let host = '';
    try { return await answerTo(ask, options, AbortSignal.any([signal, late]), (url) => { host = hostOf(url); }); } catch (error) {
      if (error instanceof FetchFailure) throw error;
      if (error instanceof OutgoingFailure) throw FetchFailure.from(error);
      signal.throwIfAborted();
      if (late.aborted) throw new FetchFailure(`“${host}” did not answer completely within ${fetchSeconds} seconds.`);
      throw new FetchFailure(reasonOf(error, host));
    }
  };
}

async function answerTo(ask: Ask, options: FetchOptions, signal: AbortSignal, onHost: (url: URL) => void): Promise<Answer> {
  let sending = sendingOf(ask, options.address);
  onHost(sending.url);
  const own = await ownFile(sending.url, sending.method, options, SCRIPT_MOST.responseBytes);
  if (own) return own;
  for (let redirects = 0; ; redirects += 1) {
    onHost(sending.url);
    const address = await destinationOf(sending.url, options, signal);
    const message = await send(sending, address, signal, options.ca);
    const { statusCode: status = 0, headers: { location } } = message;
    if (ask.redirect === 'manual' || location === undefined || !REDIRECTS.has(status)) return await answerFrom(message, sending, redirects > 0, signal);
    // Its body doesn't matter, and an endless one must not keep the connection open.
    message.destroy();
    if (ask.redirect === 'error') throw new FetchFailure(`“${hostOf(sending.url)}” leads on to another address, and the script asked not to follow.`);
    if (redirects === MOST_REDIRECTS) throw new FetchFailure(`“${hostOf(sending.url)}” leads on to other addresses more than ${MOST_REDIRECTS} times.`);
    // Headers are read byte by byte, but addresses in them are UTF-8 if anything.
    sending = next(sending, addressIn(Buffer.from(location, 'latin1').toString('utf8'), sending.url.href), status);
  }
}

function sendingOf({ url, method: given, headers, bodyBase64 }: Ask, address: string): Sending {
  const method = given.toUpperCase();
  if (!/^[A-Z]+$/.test(method) || ['CONNECT', 'TRACE', 'TRACK'].includes(method)) throw new FetchFailure('Scripts can\'t use this method. Use GET, POST, PUT, PATCH or DELETE.');
  const body = bodyBase64 === null ? null : Buffer.from(bodyBase64, 'base64');
  if (body && (method === 'GET' || method === 'HEAD')) throw new FetchFailure(`A request with ${method} can't have a body. Use POST.`);
  if (body && body.length > SCRIPT_MOST.requestBytes) throw new FetchFailure(`The body of this request is larger than ${SCRIPT_MOST.requestBytes / 1_000_000} MB, the most a script can send at once.`);
  return { url: addressIn(url, address), method, headers: headersFrom(headers), body };
}
/** The request a redirect asks for, as browsers understand it. */
function next({ url, method, headers, body }: Sending, target: URL, status: number): Sending {
  // The same server that wants to be asked safely is no other one.
  const isSame = target.origin === url.origin || (url.protocol === 'http:' && target.protocol === 'https:' && target.hostname === url.hostname && url.port === '' && target.port === '');
  const kept = isSame ? headers : forOtherOrigin(headers);
  const becomesGet = status === 303 ? method !== 'GET' && method !== 'HEAD' : status <= 302 && method === 'POST';
  // Browsers send it on. Here a key can stand in it, and whoever wrote the script named the first server only.
  if (!isSame && !becomesGet && body) throw new FetchFailure(`“${hostOf(url)}” leads on to “${hostOf(target)}”, and what a script sends goes to no other server than the one it names. Use the new address, if it is right.`);
  return becomesGet ? { url: target, method: 'GET', headers: withoutBody(kept), body: null } : { url: target, method, headers: kept, body };
}

async function answerFrom(message: IncomingMessage, { url, method }: Sending, redirected: boolean, signal: AbortSignal): Promise<Answer> {
  const status = message.statusCode ?? 0;
  // These have none, whatever their headers say.
  const isBare = method === 'HEAD' || status === 204 || status === 304;
  if (isBare) message.destroy();
  const { body, wasPacked } = isBare ? { body: Buffer.alloc(0), wasPacked: false } : await bodyOf(message, SCRIPT_MOST.responseBytes, signal);
  const headers: [string, string][] = [];
  for (let at = 0; at + 1 < message.rawHeaders.length; at += 2) headers.push([(message.rawHeaders[at] ?? '').toLowerCase(), message.rawHeaders[at + 1] ?? '']);
  // The script gets the body unpacked, so these two would be wrong.
  const fitting = wasPacked ? headers.filter(([name]) => name !== 'content-encoding' && name !== 'content-length') : headers;
  const shown = new URL(url);
  shown.hash = '';
  return { status, statusText: message.statusMessage ?? '', url: shown.href, redirected, headers: fitting, bodyBase64: body.toString('base64') };
}

/** In words, without anything from inside of the server. */
function reasonOf(error: unknown, host: string): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === 'ECONNREFUSED') return `“${host}” refused the connection.`;
  if (['ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EADDRNOTAVAIL'].includes(code)) return `“${host}” can't be reached.`;
  if (['ECONNRESET', 'EPIPE', 'ERR_STREAM_PREMATURE_CLOSE'].includes(code)) return `“${host}” ended the connection before the answer was complete.`;
  if (/CERT|SELF_SIGNED|ISSUER|SIGNATURE|ALTNAME/.test(code)) return `The certificate of “${host}” is not valid (${code}), so nothing was sent.`;
  if (/^(ERR_SSL|ERR_TLS|EPROTO)/.test(code)) return `No secure connection to “${host}” was possible.`;
  if (/^(Z_|ERR__ERROR|ERR_BROTLI|ERR_PADDING)/.test(code)) return `The answer of “${host}” is packed wrongly and can't be read.`;
  if (/^HPE_/.test(code)) return `“${host}” did not answer as a web server does.`;
  return `The request to “${host}” failed${/^[A-Z_]{3,40}$/.test(code) ? ` (${code})` : ''}.`;
}
