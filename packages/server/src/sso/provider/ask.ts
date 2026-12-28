import { destinationOf, hostOf, portOf } from '../../outgoing/destination.ts';
import type { AllowedHost, Resolve } from '../../outgoing/destination.ts';
import { OutgoingFailure } from '../../outgoing/failure.ts';
import { send } from '../../outgoing/request.ts';
import { bodyOf } from '../../outgoing/unpack.ts';
import { ProviderProblem } from './problem.ts';

/** What tests replace. */
export interface AskOptions { /** Left out: the system looks names up. */ resolve?: Resolve; /** Left out: the certificates that come with Node. */ ca?: string; /** For looking up the name and the whole answer. */ seconds?: number }
/** `form`: sent with POST. Without it the request is a GET. */
interface Asked { /** A server in the own network that an admin allowed for this provider. */ allowed: AllowedHost | null; form?: { fields: Record<string, string>; headers?: Record<string, string> } }

const MOST_BYTES = 500_000;
const SECONDS = 10;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** One request to the provider and its answer as an object. It follows no redirect, tries nothing twice and only speaks HTTPS, also in the own network. */
export async function askProvider(address: string, { allowed, form }: Asked, { resolve, ca, seconds = SECONDS }: AskOptions): Promise<{ status: number; value: Record<string, unknown> }> {
  const url = secureUrl(address);
  if (!url) throw new ProviderProblem('address');
  const signal = AbortSignal.timeout(seconds * 1000);
  try {
    const destination = await destinationOf(url, { allowed: allowed ? [allowed] : [], baseId: 'sso', ...(resolve ? { resolve } : {}) }, signal);
    const headers = new Map(Object.entries({ accept: 'application/json', 'user-agent': 'ShareTable', ...(form ? { 'content-type': 'application/x-www-form-urlencoded', ...form.headers } : {}) }));
    const message = await send({ url, method: form ? 'POST' : 'GET', headers, body: form ? Buffer.from(new URLSearchParams(form.fields).toString()) : null }, destination, signal, ca);
    try {
      const { body } = await bodyOf(message, MOST_BYTES, signal);
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
      if (!isObject(value)) throw new ProviderProblem('answer');
      return { status: message.statusCode ?? 0, value };
    } finally { message.destroy(); }
  } catch (error) { throw problemOf(error); }
}

/** null: not HTTPS, or with something in it that has no place there. */
export function secureUrl(address: unknown): URL | null {
  const url = typeof address === 'string' && address.length <= 2000 ? URL.parse(address) : null;
  return url?.protocol === 'https:' && url.username === '' && url.password === '' && url.hash === '' ? url : null;
}
export const hostAndPort = (url: URL): AllowedHost => ({ host: hostOf(url), port: portOf(url) });

function problemOf(error: unknown): ProviderProblem {
  if (error instanceof ProviderProblem) return error;
  if (error instanceof OutgoingFailure) return new ProviderProblem(error.kind === 'refused' ? 'address' : error.kind === 'tooLarge' ? 'tooLarge' : 'unreachable');
  if (error instanceof SyntaxError || error instanceof TypeError) return new ProviderProblem('answer');
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  return new ProviderProblem(/CERT|SELF_SIGNED|ISSUER|SIGNATURE|ALTNAME/.test(code) ? 'certificate' : 'unreachable');
}
