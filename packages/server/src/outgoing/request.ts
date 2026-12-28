import { Agent as HttpAgent, request as httpRequest } from 'node:http';
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { hostOf, portOf } from './destination.ts';

export interface Sending { url: URL; method: string; headers: ReadonlyMap<string, string>; body: Buffer | null }

/**
 * One request to exactly this address, without looking up the name again. Resolves when the head of the answer is here. The certificate is
 * checked against the name in the URL. No connection is used twice, and settings for a proxy in the environment don't count.
 */
export function send({ url, method, headers, body }: Sending, address: string, signal: AbortSignal, ca: string | undefined): Promise<IncomingMessage> {
  const name = hostOf(url);
  const options: RequestOptions = { host: address, port: portOf(url), path: url.pathname + url.search, method, signal, setHost: false };
  // Given as an option, `servername` keeps Node from checking the certificate against the address. An address itself is no name to send.
  const secure = { servername: isIP(name) === 0 ? name : '', rejectUnauthorized: true, ...(ca === undefined ? {} : { ca }) };
  return new Promise((resolve, reject) => {
    const request: ClientRequest = url.protocol === 'https:' ? httpsRequest({ ...options, ...secure, agent: new HttpsAgent({ keepAlive: false }) }) : httpRequest({ ...options, agent: new HttpAgent({ keepAlive: false }) });
    request.once('response', resolve);
    // Stays: an error can also come after the answer has begun, and then whoever reads the body hears of it.
    request.on('error', reject);
    // An answer with this status is never asked for. It would hand the bare connection over.
    request.on('upgrade', (_, socket) => { socket.destroy(); reject(new Error('Upgrade')); });
    request.setHeader('host', url.host);
    for (const [header, value] of headers) request.setHeader(header, value);
    request.setHeader('accept-encoding', 'gzip, deflate, br');
    if (body || ['POST', 'PUT', 'PATCH'].includes(method)) request.setHeader('content-length', body?.length ?? 0);
    request.end(body ?? undefined);
  });
}
