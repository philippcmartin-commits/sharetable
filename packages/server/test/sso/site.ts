import { newId } from '@toastable/shared';
import type { Id, SsoProviderInput } from '@toastable/shared';
import { afterEach } from 'vitest';
import type { Running } from '../../src/app/start.ts';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN, dataFolder, startIn } from '../app/client.ts';
import { CLIENT, inventedProvider } from './invented.ts';
import type { InventedProvider, Member } from './invented.ts';

export interface Reply { status: number; code: string | undefined; body: any; text: string }
/** A browser as it treats cookies: a page of another site that leads here brings only those that are `Lax`. */
export function browser(url: string) {
  const cookies = new Map<string, { value: string; line: string }>();
  const heard: string[] = [];
  let csrf = '';
  const keep = (answer: Response): void => {
    for (const line of answer.headers.getSetCookie()) { const [, name = '', value = ''] = /^([^=]+)=([^;]*)/.exec(line) ?? []; cookies.set(name, { value, line }); }
  };
  const cookie = (only = (_line: string): boolean => true): string => [...cookies].filter(([, { line }]) => only(line)).map(([name, { value }]) => `${name}=${value}`).join('; ');
  return {
    cookies, /** Every answer in full. */ heard,
    async send(method: string, path: string, body?: unknown, { origin = url } = {}): Promise<Reply> {
      const answer = await fetch(`${url}/api/v1${path}`, {
        method, body: body === undefined ? null : JSON.stringify(body), headers: { origin, 'x-csrf-token': csrf, cookie: cookie(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      });
      keep(answer);
      const text = await answer.text();
      heard.push(text);
      const parsed = text ? JSON.parse(text) : undefined;
      if (parsed?.csrfToken) csrf = parsed.csrfToken;
      return { status: answer.status, code: parsed?.error?.code, body: parsed, text };
    },
    /** Where the provider sent the browser. */
    async comeBack(to: URL | string): Promise<{ status: number; leadsTo: string | null }> {
      const answer = await fetch(to, { redirect: 'manual', headers: { cookie: cookie((line) => /samesite=lax/i.test(line)) } });
      keep(answer);
      heard.push(await answer.text());
      return { status: answer.status, leadsTo: answer.headers.get('location') };
    },
  };
}
export type Browser = ReturnType<typeof browser>;

const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

export const ADA: Member = { sub: 'number-of-ada', email: 'ada@example.com', email_verified: true, name: 'Ada' };
export const BOB: Member = { sub: 'number-of-bob', email: 'bob@example.com', email_verified: true, name: 'Bob' };
export const EVE: Member = { sub: 'number-of-eve', email: 'eve@example.com', email_verified: true, name: 'Eve' };
const PLAIN = { byAddress: false, domains: [], makesAccounts: false, confirmsAddresses: false, checksSecondFactor: false };

/** A server with a first admin who has connected an invented provider. */
export async function site(rules: Partial<SsoProviderInput> = {}) {
  let ahead = 0;
  const now = (): number => Date.now() + ahead;
  const other = await inventedProvider({ now });
  ends.push(() => other.stop());
  const folder = dataFolder();
  const running: Running = await startIn(folder, { clock: now, sso: { ca: other.certificate } });
  ends.push(() => running.stop());
  const { url, parts: { accounts, store: { db } } } = running;
  const ada = browser(url);
  await must(ada, 'POST', '/setup', { code: running.setupCode, ...ADMIN });
  const inputFor = (one: InventedProvider, more: Partial<SsoProviderInput> = {}): SsoProviderInput => ({ name: 'Company', issuer: one.issuer, clientId: CLIENT.id, secret: CLIENT.secret, ownNetwork: true, ...PLAIN, ...more });
  await must(ada, 'PUT', '/sso/rules', { address: url, passwordsOff: false });
  const providerId = (await must(ada, 'POST', '/sso/providers', inputFor(other, rules))).id as Id<'provider'>;

  /** From the click to the page that follows, as this person at the provider. `path`: which start. */
  async function there(who: Browser, member: Member, path = '/sso/sign-in', body: object = { providerId }, provider = other): Promise<Awaited<ReturnType<Browser['comeBack']>>> {
    const { address } = await must(who, 'POST', path, body);
    return who.comeBack(provider.approve(address, member));
  }
  return {
    other, folder, running, url, db, accounts, ada, providerId, inputFor, there, wait: (ms: number) => { ahead += ms; }, now,
    /** To the beginning of a code of an authenticator app. The one before it is still right then, and doesn't become too old between two lines of a test. */ toNewCode: () => { ahead += 30_000 - now() % 30_000; },
    adaId: db.prepare('SELECT id FROM users').get()?.['id'] as Id<'user'>,
    /** `there`, and what the page asks for then. */
    async finish(who: Browser, member: Member, path?: string, body?: object, provider?: InventedProvider): Promise<Reply> {
      await there(who, member, path, body, provider);
      return who.send('POST', '/sso/return', {});
    },
    /** Another provider beside the first. */
    async second(more: Partial<SsoProviderInput> = {}) {
      const one = await inventedProvider({ now, certificate: other.certificates });
      ends.push(() => one.stop());
      return { one, input: inputFor(one, { name: 'Second', ...more }) };
    },
    /** Somebody with an account and `PASSWORD`; without one if `password` is false. Signed in, if they can. */
    async person(name: string, { password = true, grants = [] as string[], tied = null as string | null } = {}): Promise<{ id: Id<'user'>; who: Browser }> {
      const id = newId('user');
      accounts.data.users.add({ id, email: `${name.toLowerCase()}@example.com`, name, passwordHash: password ? await accounts.passwords.hash(PASSWORD) : '', createdAt: new Date(now()).toISOString() });
      for (const permission of grants) accounts.data.holders.grantInstallation(id, permission as 'users.manage', 't');
      if (tied !== null) accounts.data.sso.ties.add({ id: newId('tie'), providerId, subject: tied, userId: id, email: null, via: 'invite', createdAt: 't' });
      const who = browser(url);
      if (password) await must(who, 'POST', '/session', { email: `${name.toLowerCase()}@example.com`, password: PASSWORD });
      return { id, who };
    },
    ties: () => db.prepare('SELECT subject, user_id, via FROM sso_ties ORDER BY created_at').all().map((row) => ({ ...row })),
    audit: (action: string) => accounts.data.audit.read({ action }, 100).map(({ userId, targetId, details }) => ({ userId, targetId, ...details })),
    /** The password was entered long ago. */ forget: () => { db.exec("UPDATE sessions SET confirmed_at = '2020-01-01T00:00:00.000Z'"); },
  };
}
export type Site = Awaited<ReturnType<typeof site>>;
export async function must(who: Browser, method: string, path: string, body?: unknown): Promise<any> {
  const reply = await who.send(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.text}`);
  return reply.body;
}
export const whoIs = async (who: Browser): Promise<string> => { const { body } = await who.send('GET', '/session'); return body.user?.email ?? 'nobody'; };
