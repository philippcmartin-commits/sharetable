import { createHash, createHmac, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { createServer } from 'node:https';
import type { ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { constants } from 'node:crypto';
import { certificateFor } from '../mail/certificate.ts';

/** Somebody with an account at the invented provider. `authTime` in seconds; undefined: it says none. */
export interface Member { sub: string; email?: unknown; email_verified?: unknown; name?: unknown; authTime?: number }
export type SignedWith = 'RS256' | 'PS256' | 'ES256' | 'EdDSA' | 'HS256' | 'none' | 'RS1';
export interface Key { kid: string; alg: SignedWith; privateKey: KeyObject; publicKey: KeyObject }
type Data = Record<string, unknown>;
/** What it does instead of the right thing. All of it can be changed while it runs. */
export interface Lies {
  metadata?: (data: Data) => unknown; keys?: (data: Data) => unknown; header?: (data: Data) => Data; claims?: (data: Data) => Data;
  /** The finished token. */ token?: (token: string) => unknown; /** The whole answer with the token. */ answer?: (data: Data) => unknown;
  /** Instead of any answer to this path. True: it has answered, or never will. */ instead?: (path: string, response: ServerResponse) => boolean;
}
export const CLIENT = { id: 'sharetable-test', secret: 'k3y & more:than+one%sign' };

export function newKey(alg: SignedWith, kid = randomBytes(4).toString('hex'), bits = 2048): Key {
  const pair = alg === 'ES256' ? generateKeyPairSync('ec', { namedCurve: 'P-256' }) : alg === 'EdDSA' ? generateKeyPairSync('ed25519') : generateKeyPairSync('rsa', { modulusLength: bits });
  return { kid, alg, ...pair };
}
const coded = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
/** Any token, also one that nobody should accept. `text`: what is shared, for HS256. */
export function signed(header: Data, claims: Data, key: Key, alg: SignedWith = key.alg, text = CLIENT.secret): string {
  const content = `${coded(header)}.${coded(claims)}`;
  const data = Buffer.from(content);
  const signature = alg === 'none' ? Buffer.alloc(0) : alg === 'HS256' ? createHmac('sha256', text).update(data).digest()
    : alg === 'EdDSA' ? sign(null, data, key.privateKey) : alg === 'ES256' ? sign('sha256', data, { key: key.privateKey, dsaEncoding: 'ieee-p1363' })
      : alg === 'PS256' ? sign('sha256', data, { key: key.privateKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }) : sign(alg === 'RS1' ? 'sha1' : 'sha256', data, key.privateKey);
  return `${content}.${signature.toString('base64url')}`;
}
export const publicPart = ({ kid, alg, publicKey }: Key): Data => ({ ...publicKey.export({ format: 'jwk' }), kid, alg, use: 'sig' });

/** An OpenID provider on this computer, with everything that signing in needs and a few people. It can lie in every answer. */
export async function inventedProvider({ now = () => Date.now(), members = [] as Member[], certificate = certificateFor('127.0.0.1') } = {}) {
  const codes = new Map<string, { member: Member; asked: URLSearchParams }>();
  const asked: { path: string; authorization: string | undefined; body: URLSearchParams }[] = [];
  const at = { port: 0, issuer: '' };
  const provider = {
    lies: {} as Lies, key: newKey('ES256'), asked, members, certificate: certificate.cert, /** For another one beside it, so that both are trusted. */ certificates: certificate, client: { ...CLIENT },
    get issuer(): string { return at.issuer; }, get port(): number { return at.port; },
    /** How often it was asked for something. */ count: (path: string): number => asked.filter((one) => one.path === path).length,
    /** The person signs in there: the address to which the provider sends the browser back. */
    approve(leaving: string, member: Member, more: Record<string, string> = {}): URL {
      const wanted = new URL(leaving).searchParams;
      const code = randomBytes(16).toString('hex');
      codes.set(code, { member, asked: wanted });
      const back = new URL(wanted.get('redirect_uri') ?? '');
      for (const [name, value] of Object.entries({ code, state: wanted.get('state') ?? '', ...more })) back.searchParams.set(name, value);
      return back;
    },
    stop: async (): Promise<void> => { await new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }); },
  };
  const metadata = (): Data => ({
    issuer: at.issuer, authorization_endpoint: `${at.issuer}/authorize`, token_endpoint: `${at.issuer}/token`, jwks_uri: `${at.issuer}/keys`, response_types_supported: ['code'],
    id_token_signing_alg_values_supported: ['ES256'], token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
  });
  const send = (response: ServerResponse, value: unknown, status = 200): void => { response.writeHead(status, { 'content-type': 'application/json' }).end(typeof value === 'string' ? value : JSON.stringify(value)); };
  const refuse = (response: ServerResponse, error: string): void => { send(response, { error }, 400); };

  function token(response: ServerResponse, authorization: string | undefined, body: URLSearchParams): void {
    const inHeader = Buffer.from(authorization?.replace(/^Basic /, '') ?? '', 'base64').toString().split(':').map((part) => decodeURIComponent(part.replaceAll('+', ' ')));
    const [id, secret] = authorization ? inHeader : [body.get('client_id'), body.get('client_secret')];
    const known = codes.get(body.get('code') ?? '');
    codes.delete(body.get('code') ?? '');
    if (id !== provider.client.id || secret !== provider.client.secret) { refuse(response, 'invalid_client'); return; }
    if (!known || body.get('redirect_uri') !== known.asked.get('redirect_uri') || createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url') !== known.asked.get('code_challenge')) { refuse(response, 'invalid_grant'); return; }
    const { member: { authTime, ...member } } = known;
    const seconds = Math.floor(now() / 1000);
    const right = { iss: at.issuer, aud: id, exp: seconds + 300, iat: seconds, nonce: known.asked.get('nonce'), ...member, ...(authTime === undefined ? {} : { auth_time: authTime }) };
    const { header = (data) => data, claims = (data) => data, token: last = (text) => text, answer = (data) => data } = provider.lies;
    const made = signed(header({ alg: provider.key.alg, kid: provider.key.kid, typ: 'JWT' }), claims(right), provider.key);
    send(response, answer({ access_token: 'at-of-the-provider', token_type: 'Bearer', expires_in: 300, id_token: last(made) }));
  }
  /** For the browser: whoever clicks is that person. `prompt=login` or not, it always asks. */
  function choose(response: ServerResponse, leaving: string): void {
    const again = new URL(leaving).searchParams.get('prompt') === 'login';
    const link = (member: Member): string => provider.approve(leaving, { ...member, ...(again ? { authTime: Math.floor(now() / 1000) } : {}) }).href.replaceAll('&', '&amp;');
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>Invented provider</title><h1>Who are you?</h1>${provider.members.map((member) => `<p><a href="${link(member)}">${String(member.name)}</a></p>`).join('')}`);
  }

  const server = createServer(certificate, (request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => { parts.push(part); }).on('end', () => {
      const path = new URL(request.url ?? '', at.issuer).pathname;
      const body = new URLSearchParams(Buffer.concat(parts).toString());
      asked.push({ path, authorization: request.headers.authorization, body });
      if (provider.lies.instead?.(path, response)) return;
      if (path === '/.well-known/openid-configuration') send(response, provider.lies.metadata?.(metadata()) ?? metadata());
      else if (path === '/keys') { const right = { keys: [publicPart(provider.key)] }; send(response, provider.lies.keys?.(right) ?? right); }
      else if (path === '/token') token(response, request.headers.authorization, body);
      else if (path === '/authorize') choose(response, `${at.issuer}${request.url ?? ''}`);
      else response.writeHead(404).end();
    });
  });
  server.on('tlsClientError', () => undefined);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  at.port = (server.address() as AddressInfo).port;
  at.issuer = `https://127.0.0.1:${at.port}`;
  return provider;
}
export type InventedProvider = Awaited<ReturnType<typeof inventedProvider>>;
