import { speech, t } from '@sharetable/shared';
import type { AnswerOf, BodyInput, QueryInput, ROUTES, RouteName } from '@sharetable/shared';
import { ADDRESSES } from './addresses.ts';
import { ApiError, errorFrom } from './ApiError.ts';
import { doorFor, doorIn } from './door.ts';
import { doubtLink, throughLink } from './linkDoor.ts';
import { uploading } from './uploading.ts';

type Names<Path extends string> = Path extends `${string}:${infer Name}/${infer Rest}` ? Name | Names<`/${Rest}`> : Path extends `${string}:${infer Name}` ? Name : never;
type Body<N extends RouteName> = [BodyInput<N>] extends [undefined] ? { body?: /** For routes that take a file. */ FormData } : { body: BodyInput<N> };
type Query<N extends RouteName> = [QueryInput<N>] extends [undefined] ? { query?: never } : { query?: QueryInput<N> };
type Places<N extends RouteName> = [Names<(typeof ROUTES)[N]['path']>] extends [never] ? { params?: never } : { params: Record<Names<(typeof ROUTES)[N]['path']>, string> };
interface More {
  signal?: AbortSignal; /** The same key for a repeated try, so nothing is written twice. */ idempotencyKey?: string;
  /** For a file: how much of it has been sent, from 0 to 1. */ onProgress?: (share: number) => void;
  /** Only for a file that a stranger adds to a form. A body with a file has no place for it. */ formSecret?: string;
}
type RequestOf<N extends RouteName> = Places<N> & Body<N> & Query<N> & More;
type Anything = More & { params?: Record<string, string>; body?: unknown; query?: Record<string, unknown> };

/** What the rest of the app does when a request needs more than an answer. Set once at the start. */
interface Around {
  /** The session is over. */ signedOut(): void;
  /** Asks for the password. true: entered, try again. */ confirm(): Promise<boolean>;
}
let around: Around = { signedOut: () => {}, confirm: () => Promise.resolve(false) };
export const setAround = (next: Around): void => { around = next; };

let csrfToken = '';
/** Every answer that has a new session brings a new one. */
export const setCsrfToken = (token: string): void => { csrfToken = token; };

/** `signIn`: the session is over, and only what signing in needs is asked for. `nothing`: the page is about to be loaded anew, so nobody gets an answer any more. */
let allowed: 'all' | 'signIn' | 'nothing' = 'all';
export const allowRequests = (which: typeof allowed): void => { allowed = which; };
/** These say themselves what it means when nobody is signed in. */
const FOR_SIGNING_IN: ReadonlySet<RouteName> = new Set<RouteName>(['signIn', 'session', 'signOut', 'setupState', 'ssoOffer', 'askNewPassword', 'startSsoSignIn', 'startSsoInvite', 'finishSso']);

/** Asks the server. Names, parameters, body and answer are checked by the compiler. Throws an `ApiError`. */
export async function call<N extends RouteName>(name: N, ...[request]: Record<string, never> extends RequestOf<N> ? [RequestOf<N>?] : [RequestOf<N>]): Promise<AnswerOf<N>> {
  const asked = (request ?? {}) as Anything;
  if (allowed === 'nothing') return new Promise(() => {});
  if (allowed === 'signIn' && !FOR_SIGNING_IN.has(name)) throw new ApiError('notSignedIn', t('You are not signed in any more.'));
  const sessionBefore = csrfToken;
  try { return await send(name, asked) as AnswerOf<N>; } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === 'passwordNeeded' && await around.confirm()) return await send(name, asked) as AnswerOf<N>;
    if (error.code === 'notSignedIn' && !FOR_SIGNING_IN.has(name)) {
      // A slow answer about the session before this one. Nothing was done, so it is asked again.
      if (sessionBefore !== csrfToken) return await send(name, asked) as AnswerOf<N>;
      around.signedOut();
    }
    throw error;
  }
}

/** The address of a route with its parameters filled in, for example for a download. */
export function addressOf(name: RouteName, params: Record<string, string> = {}): string {
  const address = ADDRESSES[name];
  return address.slice(address.indexOf(' ') + 1).replace(/:(\w+)/g, (_, key: string) => encodeURIComponent(params[key] ?? ''));
}
async function send(name: RouteName, asked: Anything): Promise<unknown> {
  const way = throughLink(name, asked);
  if (!way) return ask(name, asked);
  try { return way.read(await ask(way.name, { body: way.body, ...(asked.signal ? { signal: asked.signal } : {}) })); } catch (error) {
    if (error instanceof ApiError && error.code === 'notFound') doubtLink(asked.params?.['baseId'] ?? '');
    throw error;
  }
}
async function ask(name: RouteName, { params, body, query, signal, idempotencyKey, onProgress, formSecret }: Anything): Promise<unknown> {
  const method = ADDRESSES[name].split(' ', 1)[0] ?? 'GET';
  // Through a page instead of the base. A route that no page opens refuses it.
  const door = doorFor(params?.['baseId'] ?? '');
  const search = new URLSearchParams(Object.entries({ ...query, ...door }).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]]))).toString();
  const isFile = body instanceof FormData;
  const address = `${addressOf(name, door ? { ...params, baseId: doorIn(params?.['baseId'] ?? '')?.baseId ?? '' } : params)}${search && `?${search}`}`;
  const headers = {
    'x-language': speech().language, ...(method === 'GET' ? {} : { 'x-csrf-token': csrfToken }), ...(body === undefined || isFile ? {} : { 'content-type': 'application/json' }),
    ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}), ...(formSecret ? { 'x-form-secret': formSecret } : {}),
  };
  const stopping = signal ? { signal } : {};
  const sent = isFile && onProgress ? uploading(address, { headers, body, onProgress, ...stopping })
    : fetch(address, { method, credentials: 'same-origin', headers, ...stopping, ...(body === undefined ? {} : { body: isFile ? body : JSON.stringify(body) }) });
  const answer = await sent.catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new ApiError('offline', t('The server cannot be reached.'));
  });
  const content: unknown = await answer.json().catch(() => null);
  if (!answer.ok) throw errorFrom(answer.status, content);
  const token = (content as { csrfToken?: unknown } | null)?.csrfToken;
  // Whoever asks for the session looks first whether it is still the same person.
  if (typeof token === 'string' && name !== 'session') setCsrfToken(token);
  return content;
}
