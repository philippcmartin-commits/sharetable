import { afterEach } from 'vitest';
import { ProviderClient } from '../../../src/sso/provider/client.ts';
import type { Leaving, Provider } from '../../../src/sso/provider/client.ts';
import type { AskOptions } from '../../../src/sso/provider/ask.ts';
import type { Claims } from '../../../src/sso/provider/idToken.ts';
import { ProviderProblem } from '../../../src/sso/provider/problem.ts';
import { CLIENT, inventedProvider } from '../invented.ts';
import type { InventedProvider, Member } from '../invented.ts';

const running: InventedProvider[] = [];
afterEach(async () => { await Promise.all(running.splice(0).map((one) => one.stop())); });

export const EVE: Member = { sub: 'eve-1', email: 'eve@example.com', email_verified: true, name: 'Eve' };
/** One provider, and somebody who signs in there as our server would let them. */
export async function talk(more: AskOptions = {}) {
  let now = Date.parse('2026-12-25T10:00:00.000Z');
  const other = await inventedProvider({ now: () => now });
  running.push(other);
  const client = new ProviderClient(() => now, { ca: other.certificate, resolve: () => Promise.reject(new Error('No name is looked up in a test')), ...more });
  const provider: Provider = { issuer: other.issuer, clientId: CLIENT.id, secret: CLIENT.secret, allowed: { host: '127.0.0.1', port: other.port } };
  const leaving: Leaving = { state: 'state-1', nonce: 'nonce-1', verifier: 'v'.repeat(43), redirectUri: 'http://localhost:4300/api/v1/sso/return', wantsName: false, again: false };
  return {
    other, client, provider, leaving, wait: (ms: number) => { now += ms; }, now: () => now,
    /** The whole way, for this person. `iss`: from the address of the return. */
    async whoIs(member: Member = EVE, { iss = null, ...changes }: Partial<Leaving> & { iss?: string | null } = {}): Promise<Claims> {
      const { nonce, verifier, redirectUri } = { ...leaving, ...changes };
      const code = other.approve(await client.leavingTo(provider, leaving), member).searchParams.get('code') ?? '';
      return client.whoIs(provider, { code, iss, nonce, verifier, redirectUri, startedAt: now });
    },
  };
}
/** Why it was refused, as `token: nonce`. */
export async function problemOf(work: () => Promise<unknown>): Promise<string> {
  try { await work(); return 'none'; } catch (error) { if (error instanceof ProviderProblem) return error.message; throw error; }
}
