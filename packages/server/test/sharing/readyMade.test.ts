import { beforeEach, describe, expect, it } from 'vitest';
import { stepAt, totpCode } from '../../src/accounts/totp.ts';
import { storeMailServer } from '../../src/data/mail/server.ts';
import { OTHER_PASSWORD, fromBase32 } from '../accounts/world.ts';
import { browser } from '../app/client.ts';
import type { Browser } from '../app/client.ts';
import { agency } from './agency.ts';
import type { Agency } from './agency.ts';

let a: Agency;
beforeEach(async () => { a = await agency(); await a.projectPage(); });
const CLEO = { email: 'Cleo@example.com', name: 'Cleo Varga' };
const forClient = (to: object = CLEO) => ({ to, role: 'editor', client: a.asClient('Acme'), open: [] });
const users = async (who = 'ada') => (await a.must(who, 'GET', '/users')).users as { id: string; name: string; waits: boolean; groupIds: string[] }[];
const cleo = async () => (await users()).find(({ name }) => name.startsWith('Cleo'));
const invites = async () => (await a.must('ada', 'GET', '/users/invites')).invites as { id: string; account: object | null; groupIds: string[] }[];
const signIn = async (email: string, password: string, code?: string): Promise<{ own: Browser; status: number; code: string | undefined }> => {
  const own = browser(a.running.url);
  const { status, code: why } = await own.send('POST', '/session', { email, password, ...(code ? { code } : {}) });
  return { own, status, code: why };
};
/** Somebody takes their phone, and the clock moves on, because a code counts once. */
async function setUpPhone(own: Browser): Promise<() => string> {
  const secret = fromBase32((await own.send('POST', '/me/totp')).body.secret);
  const now = (): string => { a.clock.ms += 30_000; return totpCode(secret, stepAt(new Date(a.clock.ms))); };
  expect((await own.send('PUT', '/me/totp', { code: now() })).status).toBe(200);
  return now;
}

describe('an account that the team set up for a client', () => {
  it('is there at once with its group, waits for a password, and opens the one interface with what is theirs', async () => {
    const secret = await a.invite(forClient());
    const waiting = await cleo();
    expect(waiting).toMatchObject({ name: 'Cleo Varga', waits: true, groupIds: [expect.any(String)] });
    expect(await invites()).toMatchObject([{ account: { id: waiting?.id, name: 'Cleo Varga' }, groupIds: waiting?.groupIds, interface: { name: 'Portal' } }]);
    expect((await signIn('cleo@example.com', '')).status).not.toBe(200);
    expect((await signIn('cleo@example.com', OTHER_PASSWORD)).status).toBe(401);
    expect((await a.look(secret)).body).toEqual({ email: 'cleo@example.com', to: 'Portal', hasAccount: false, name: 'Cleo Varga' });
    expect((await a.accept('Cleo V.', secret)).status).toBe(200);
    expect(await cleo()).toMatchObject({ id: waiting?.id, name: 'Cleo V.', waits: false });
    expect(await invites()).toEqual([]);
    expect((await a.as('Cleo V.').send('GET', a.inBase)).status).toBe(404);
    expect((await a.as('Cleo V.').send('GET', '/workspaces')).body.workspaces).toMatchObject([{ name: '', bases: [{ onlyInterfaces: true }] }]);
    expect((await a.accept('Again', secret)).status).toBe(404);
    expect((await signIn('cleo@example.com', OTHER_PASSWORD)).status).toBe(200);
  });
  it('leaves nothing behind if the sharing is refused', async () => {
    expect((await a.share('ada', { ...forClient(), client: a.asClient('Acme', []) })).status).toBe(409);
    expect(await cleo()).toBeUndefined();
    expect((await a.share('olga', { to: CLEO, role: 'viewer', open: [] })).status).toBe(403);
    await a.invite({ to: { email: CLEO.email }, role: 'viewer', open: [] });
    expect((await a.share('ada', forClient())).status).toBe(409);
    expect(await cleo()).toBeUndefined();
  });
  it('whose invite is withdrawn stays and waits, until somebody makes a link for a password', async () => {
    const secret = await a.invite(forClient());
    const [open] = await invites();
    await a.must('ada', 'DELETE', `/users/invites/${open?.id}`);
    expect((await a.accept('Cleo', secret)).status).toBe(404);
    const waiting = await cleo();
    expect(waiting?.waits).toBe(true);
    const { secret: reset } = await a.must('ada', 'POST', `/users/${waiting?.id}/reset`, { byMail: false });
    expect((await browser(a.running.url).send('POST', '/password/reset', { secret: reset, password: OTHER_PASSWORD })).status).toBe(200);
    expect((await signIn('cleo@example.com', OTHER_PASSWORD)).status).toBe(200);
  });
  it('closes the invite when it is suspended, removed, or got a password another way', async () => {
    const secret = await a.invite(forClient());
    const id = (await cleo())?.id;
    await a.must('ada', 'PATCH', `/users/${id}`, { suspended: true });
    expect([(await a.look(secret)).status, await invites()]).toEqual([404, []]);
    await a.must('ada', 'PATCH', `/users/${id}`, { suspended: false });
    expect((await a.look(secret)).status).toBe(404);
    const { secret: reset } = await a.must('ada', 'POST', `/users/${id}/reset`, { byMail: false });
    await browser(a.running.url).send('POST', '/password/reset', { secret: reset, password: OTHER_PASSWORD });
    expect([(await a.accept('Somebody else', secret)).status, await invites()]).toEqual([404, []]);
  });
  it('can be set up again after it was removed, and the old link stays dead', async () => {
    const old = await a.invite(forClient());
    await a.must('ada', 'DELETE', `/users/${(await cleo())?.id}`);
    const fresh = await a.invite({ to: CLEO, role: 'viewer', open: [] });
    expect([(await a.look(old)).status, (await a.look(fresh)).status]).toEqual([404, 200]);
  });
  it('belongs to the person once they came: an older link for a password is over', async () => {
    const secret = await a.invite(forClient());
    const { secret: reset } = await a.must('ada', 'POST', `/users/${(await cleo())?.id}/reset`, { byMail: false });
    expect((await a.accept('Cleo', secret)).status).toBe(200);
    expect((await browser(a.running.url).send('POST', '/password/reset', { secret: reset, password: 'another long password' })).status).toBe(404);
  });
  it('gives nobody more than whoever made the link has, also if the account gets more later', async () => {
    await a.must('ada', 'POST', '/groups', { name: 'Helpers' });
    const secret = (await a.must('mona', 'POST', '/users/invites', { ...CLEO, groupIds: [], byMail: false })).secret as string;
    const id = (await cleo())?.id;
    expect((await a.look(secret)).body).toMatchObject({ to: null, name: 'Cleo Varga' });
    await a.must('ada', 'PUT', `${a.inBase}/access`, { principal: { type: 'user', id }, scope: { level: 'base', id: a.base }, role: 'owner' });
    expect((await a.accept('Mona in disguise', secret)).status).toBe(404);
  });
  it('can be made in the list of users too, with groups, and an invite is sent again to the same account', async () => {
    const { id: group } = await a.must('ada', 'POST', '/groups', { name: 'Helpers' });
    const old = (await a.must('ada', 'POST', '/users/invites', { ...CLEO, groupIds: [group], byMail: false })).secret as string;
    expect(await cleo()).toMatchObject({ waits: true, groupIds: [group] });
    expect((await a.send('ada', 'POST', '/users/invites', { ...CLEO, groupIds: [], byMail: false })).status).toBe(409);
    storeMailServer(a.db, { host: '127.0.0.1', port: 9, encryption: 'none', user: null, passwordEncrypted: null, sender: { address: 'tables@example.com', name: '' }, allowText: false, appAddress: 'https://tables.example.com', since: '2026-12-01T00:00:00.000Z' });
    const [open] = await invites();
    const again = (await a.must('ada', 'POST', `/users/invites/${open?.id}/send`)).secret as string;
    expect([(await a.look(old)).status, (await a.look(again)).body.name]).toEqual([404, 'Cleo Varga']);
    expect((await a.accept('Cleo', again)).status).toBe(200);
  });
});

describe('a second factor for everybody from outside', () => {
  const ask = (on: boolean) => a.must('ada', 'PATCH', '/settings', { secondFactorOutside: on });
  it('is asked of a client before they see anything, and of nobody who works in a base or manages people', async () => {
    await ask(true);
    const secret = await a.invite(forClient());
    await a.accept('Cleo', secret);
    const own = a.as('Cleo');
    expect((await own.send('GET', '/session')).body).toMatchObject({ mustSetUpTotp: true });
    expect((await own.send('GET', a.all)).status).toBe(401);
    const code = await setUpPhone(own);
    expect((await own.send('GET', a.all)).status).toBe(200);
    expect((await own.send('DELETE', '/me/totp')).status).toBe(409);
    expect((await signIn('cleo@example.com', OTHER_PASSWORD)).code).toBe('secondFactorNeeded');
    expect((await signIn('cleo@example.com', OTHER_PASSWORD, code())).status).toBe(200);
    for (const who of ['ada', 'olga', 'mona']) expect((await a.must(who, 'GET', '/session')).mustSetUpTotp, who).toBe(false);
  });
  it('is asked at once of a client who is in already, and not any more once they work in the base', async () => {
    await a.accept('Cleo', await a.invite({ to: { email: CLEO.email }, role: 'viewer', open: [] }));
    const own = a.as('Cleo');
    expect((await own.send('GET', a.all)).status).toBe(200);
    await ask(true);
    expect((await own.send('GET', a.all)).status).toBe(401);
    await a.must('ada', 'PUT', `${a.inBase}/access`, { principal: { type: 'user', id: (await cleo())?.id }, scope: { level: 'base', id: a.base }, role: 'viewer' });
    expect((await own.send('GET', a.inBase)).status).toBe(200);
  });
});
