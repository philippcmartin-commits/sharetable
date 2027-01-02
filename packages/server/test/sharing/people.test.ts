import { beforeEach, describe, expect, it } from 'vitest';
import type { SharingAnswer } from '@toastable/shared';
import { refused } from '../automationApi/office.ts';
import { storeMailServer } from '../../src/data/mail/server.ts';
import { agency } from './agency.ts';
import type { Agency } from './agency.ts';

let a: Agency;
beforeEach(async () => { a = await agency(); await a.projectPage(); });
const to = (email: string, role = 'viewer', more: object = {}) => ({ to: { email }, role, open: [], ...more });
const read = async (who = 'ada'): Promise<SharingAnswer> => a.must(who, 'GET', a.sharing);
const roleOf = async (name: string) => (await read()).people.find((one) => one.name === name)?.roles;

describe('somebody new', () => {
  it('gets the account and the role with one link, and finds the interface and nothing else', async () => {
    const secret = await a.invite(to('Cleo@example.com', 'commenter'));
    expect((await read()).inviting?.invites).toEqual([expect.objectContaining({ email: 'cleo@example.com', groupIds: [], interface: { id: a.portal, baseId: a.base, name: 'Portal', role: 'commenter' } })]);
    expect((await a.look(secret)).body).toEqual({ email: 'cleo@example.com', to: 'Portal', hasAccount: false, name: null });
    expect((await a.accept('Cleo', secret)).status).toBe(200);
    expect(await roleOf('Cleo')).toEqual(['commenter']);
    expect((await a.as('Cleo').send('GET', '/workspaces')).body.workspaces).toEqual([{ id: a.workspaceId, name: '', permissions: [], bases: [{ id: a.base, name: '', onlyInterfaces: true }] }]);
    const { interfaces } = (await a.as('Cleo').send('GET', a.all)).body;
    expect(interfaces).toMatchObject([{ name: 'Portal', canShare: false, pages: [{ name: 'Projects' }] }]);
    expect((await a.as('Cleo').send('GET', a.inBase)).status).toBe(404);
    expect((await a.accept('Again', secret)).status).toBe(404);
    const [entry] = a.rows("SELECT details FROM audit_log WHERE action = 'acceptInvite'");
    expect(JSON.parse(String(entry?.['details']))).toMatchObject({ result: 'done', invitedBy: expect.any(String), interfaceId: a.portal, role: 'commenter' });
  });
  it('gets neither if one of both fails', async () => {
    const secret = await a.invite(to('cleo@example.com'));
    a.db.exec("CREATE TRIGGER broken BEFORE INSERT ON role_grants BEGIN SELECT RAISE(ABORT, 'broken'); END");
    expect((await a.accept('Cleo', secret)).status).toBe(500);
    a.db.exec('DROP TRIGGER broken');
    expect(a.rows("SELECT id FROM users WHERE email = 'cleo@example.com'")).toEqual([]);
    expect((await a.accept('Cleo', secret)).status).toBe(200);
  });
  it.each<[string, () => Promise<unknown>]>([
    ['the inviter does not manage the access any more', async () => {
      const [grant] = (await a.must('ada', 'GET', `${a.inBase}/access`)).roles.filter((one: { principal: { id: string }; role: string }) => one.principal.id === a.people.get('olga') && one.role === 'owner');
      await a.must('ada', 'DELETE', `${a.inBase}/access/${grant.id}`);
    }],
    ['the inviter is shut out of this interface', () => a.role('olga', 'interface', a.portal, 'none')],
    ['the inviter does not manage people any more', async () => {
      const { permissions } = await a.must('ada', 'GET', '/installation-permissions');
      await a.must('ada', 'DELETE', `/installation-permissions/${permissions.find((one: { principal: { id: string } }) => one.principal.id === a.people.get('olga')).id}`);
    }],
    ['the inviter is suspended', () => a.must('ada', 'PATCH', `/users/${a.people.get('olga')}`, { suspended: true })],
    ['the interface is in the trash', () => a.must('ada', 'DELETE', a.inPortal)],
    ['the invite was withdrawn', async () => a.must('ada', 'DELETE', `/users/invites/${(await read()).inviting?.invites[0]?.id}`)],
  ])('stays outside, with the answer of an unknown link, when %s', async (_, happens) => {
    await a.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: a.people.get('olga') }, permission: 'users.manage' });
    await a.signIn('olga');
    const secret = await a.invite(to('cleo@example.com', 'editor'), 'olga');
    expect((await a.look(secret)).status).toBe(200);
    await happens();
    const [looked, unknown] = [await a.look(secret), await a.look('x'.repeat(40))];
    expect([looked.status, looked.body]).toEqual([404, unknown.body]);
    expect((await a.accept('Cleo', secret)).status).toBe(404);
    expect(a.rows("SELECT id FROM users WHERE email = 'cleo@example.com'")).toEqual([]);
  });
  it.each([['is shut out of the interface', 'none'], ['has it only for themselves now', 'owner']] as const)('is not brought in by an invite for a client once the inviter %s', async (_, role) => {
    await a.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: a.people.get('olga') }, permission: 'users.manage' });
    await a.signIn('olga');
    const secret = await a.invite(to('cleo@example.com', 'viewer', { client: a.asClient('Acme') }), 'olga');
    expect((await a.look(secret)).status).toBe(200);
    await a.role('olga', 'interface', a.portal, role);
    if (role === 'owner') {
      const { roles } = await a.must('ada', 'GET', `${a.inBase}/access`);
      await a.must('ada', 'DELETE', `${a.inBase}/access/${roles.find((one: { principal: { id: string }; scope: { level: string } }) => one.principal.id === a.people.get('olga') && one.scope.level === 'base').id}`);
    }
    expect([(await a.look(secret)).status, (await a.accept('Cleo', secret)).status]).toEqual([404, 404]);
  });
  it('has one open invite, and none is replaced without a word', async () => {
    await a.invite(to('cleo@example.com'));
    await refused(a.share('ada', to('cleo@example.com', 'editor')), 'conflict', /already an open invite/);
    await refused(a.send('ada', 'POST', '/users/invites', { email: 'cleo@example.com' }), 'conflict', /to an interface/);
    await a.must('ada', 'POST', '/users/invites', { email: 'dora@example.com' });
    await refused(a.share('ada', to('dora@example.com')), 'conflict', /already an open invite/);
  });
  it('takes the role along when the invite is sent again, and only from whoever may give it', async () => {
    const first = await a.invite(to('cleo@example.com', 'editor'));
    storeMailServer(a.db, { host: '127.0.0.1', port: 9, encryption: 'none', user: null, passwordEncrypted: null, sender: { address: 'tables@example.com', name: '' }, allowText: false, appAddress: 'https://tables.example.com', since: '2026-12-01T00:00:00.000Z' });
    const id = (await read()).inviting?.invites[0]?.id;
    await refused(a.send('olga', 'POST', `/users/invites/${id}/send`), 'notAllowed');
    // Mona manages people, but has nothing to give in this base.
    await refused(a.send('mona', 'POST', `/users/invites/${id}/send`), 'conflict', /Share the interface again/);
    expect((await a.look(first)).status).toBe(200);
    const { secret } = await a.must('ada', 'POST', `/users/invites/${id}/send`);
    expect((await a.look(first)).status).toBe(404);
    expect((await a.accept('Cleo', secret)).status).toBe(200);
    expect(await roleOf('Cleo')).toEqual(['editor']);
  });
});

describe('who may what', () => {
  it('without managing people one gives roles to those who are there, and is told whom to ask for the rest', async () => {
    const seen = await read('olga');
    expect(seen).toMatchObject({ inviting: null, mayInvite: ['Ada', 'mona'] });
    await a.person('ben', null);
    expect((await a.must('olga', 'POST', a.sharing, { to: { userId: a.people.get('ben') }, role: 'editor' }))).toEqual({ invite: null });
    expect(await roleOf('ben')).toEqual(['editor']);
    // The same words for an address that has an account and for one that hasn't.
    const [known, unknown] = [await a.share('olga', to('ben@example.com')), await a.share('olga', to('nobody@example.com'))];
    expect(known.body).toEqual(unknown.body);
    expect([known.status, known.body.error.message]).toEqual([403, expect.stringMatching(/manages people/)]);
    await refused(a.share('olga', { to: { userId: a.people.get('guest') }, role: 'viewer', client: a.asClient('Acme') }), 'notAllowed', /manages people/);
    expect(a.rows('SELECT id FROM groups')).toEqual([]);
  });
  it('whoever is shut out of this interface finds nothing here, whatever they manage in the base', async () => {
    await a.role('olga', 'interface', a.portal, 'none');
    for (const [method, more, body] of [['GET', '', undefined], ['POST', '/plan', { role: 'viewer' }], ['POST', '/preview', { role: 'viewer' }], ['POST', '', { to: { userId: a.people.get('mona') }, role: 'viewer' }]] as const) {
      expect((await a.send('olga', method, `${a.sharing}${more}`, body)).status, more).toBe(404);
    }
  });
  it('managing people alone opens nothing here', async () => {
    expect((await a.send('mona', 'GET', a.sharing)).status).toBe(404);
    expect((await a.share('mona', to('cleo@example.com'))).status).toBe(404);
  });
  it('nobody gives more than they have', async () => {
    await a.must('ada', 'POST', '/roles', { name: 'Sharer', rank: 50, permissions: ['record.read', 'view.personal', 'access.manage'] });
    const { id } = (await a.must('ada', 'GET', '/roles')).roles.find((one: { name: string }) => one.name === 'Sharer');
    await a.person('sam', null);
    await a.role('sam', 'base', a.base, id);
    await a.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: a.people.get('sam') }, permission: 'users.manage' });
    await a.signIn('sam');
    await refused(a.share('sam', to('cleo@example.com', 'editor')), 'notAllowed', /do not have yourself/);
    await refused(a.share('sam', { to: { userId: a.people.get('mona') }, role: 'editor' }), 'notAllowed', /do not have yourself/);
    expect(a.rows('SELECT id FROM account_links')).toEqual([]);
    const reply = await a.share('sam', to('cleo@example.com', 'viewer'));
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  });
  it('somebody with an account has it at once, and an own role is not changed by accident', async () => {
    await a.person('ben', null);
    expect((await a.must('ada', 'POST', a.sharing, to('ben@example.com', 'editor')))).toEqual({ invite: null });
    await refused(a.share('ada', to('ben@example.com', 'viewer')), 'conflict', /another role/);
    expect(await roleOf('ben')).toEqual(['editor']);
    await a.must('ada', 'PATCH', `/users/${a.people.get('ben')}`, { suspended: true });
    await refused(a.share('ada', to('ben@example.com', 'editor')), 'conflict', /suspended/);
  });
  it('says where a role comes from', async () => {
    const { people } = await read();
    expect(people.map(({ name, roles, grants }) => [name, roles, grants.map(({ level }) => level)])).toEqual([['Ada', ['owner'], ['workspace']], ['guest', ['viewer'], ['interface']], ['olga', ['owner'], ['base']]]);
  });
  it('an interface of another base is not here', async () => {
    const other = (await a.must('ada', 'POST', `/workspaces/${a.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
    for (const [method, more] of [['GET', ''], ['POST', '/plan'], ['POST', '/preview'], ['POST', '']] as const) {
      const body = method === 'GET' ? undefined : { role: 'viewer', ...(more === '' ? { to: { email: 'cleo@example.com' } } : {}) };
      expect((await a.send('ada', method, `/bases/${other}/interfaces/${a.portal}/sharing${more}`, body)).status, more).toBe(404);
    }
  });
});
