import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { agency } from './agency.ts';
import type { Agency } from './agency.ts';

let a: Agency;
/** For Cleo, who gets an account before she opens the link. */
let secret: string;
const to = (more: object = {}) => ({ to: { email: 'cleo@example.com' }, role: 'commenter', open: [], ...more });
const take = (who = 'cleo', what = secret) => a.send(who, 'POST', '/invites/take', { secret: what });
const roles = (): unknown[] => a.rows(`SELECT role FROM role_grants WHERE scope_level = 'interface' AND principal_id = '${a.people.get('cleo')}'`).map((row) => row['role']);
const groups = (): unknown[] => a.rows(`SELECT g.name FROM group_members m JOIN groups g ON g.id = m.group_id WHERE m.user_id = '${a.people.get('cleo')}'`).map((row) => row['name']);
const isOpen = (): boolean => a.rows('SELECT used_at FROM account_links').some((row) => row['used_at'] === null);
const client = () => to({ role: 'viewer', client: a.asClient('Acme') });

beforeEach(async () => { a = await agency(); await a.projectPage(); });
const invited = async (body: object = to(), by = 'ada'): Promise<void> => { secret = await a.invite(body, by); await a.person('cleo', null); };

describe('an invite for somebody who has an account by now', () => {
  it('says so, makes no second account, and gives the role to the one that is there', async () => {
    await invited();
    expect((await a.look(secret)).body).toEqual({ email: 'cleo@example.com', to: 'Portal', hasAccount: true, name: null });
    expect((await a.accept('Second', secret)).status).toBe(404);
    expect([roles(), isOpen()]).toEqual([[], true]);
    expect((await take()).status).toBe(200);
    expect([roles(), isOpen()]).toEqual([['commenter'], false]);
    expect((await a.must('cleo', 'GET', a.all)).interfaces).toMatchObject([{ name: 'Portal' }]);
    const [entry] = a.rows("SELECT user_id, details FROM audit_log WHERE action = 'takeInvite'");
    expect([entry?.['user_id'], JSON.parse(String(entry?.['details']))]).toEqual([a.people.get('cleo'), expect.objectContaining({ result: 'done', invitedBy: expect.any(String), role: 'commenter' })]);
    expect((await take()).status).toBe(404);
  });
  it('brings a client into the group with its limits, and never without them', async () => {
    for (const name of ['Acme', 'Bolt']) await a.add(a.projects, { [a.title]: `Roof ${name}`, [a.client]: name });
    await invited(client());
    expect((await take()).status).toBe(200);
    expect([groups(), roles()]).toEqual([['Acme'], []]);
    const page = (await a.must('cleo', 'GET', a.all)).interfaces[0].pages[0].id;
    expect(JSON.stringify(await a.must('cleo', 'POST', `${a.inBase}/tables/${a.projects}/records/list?page=${page}`, {}))).not.toContain('Bolt');
  });
  it('is only for the same address, whoever holds the link', async () => {
    await invited();
    await refused(take('guest'), 'conflict', /another address/);
    expect((await take('cleo', 'x'.repeat(40))).status).toBe(404);
    expect([roles(), isOpen()]).toEqual([[], true]);
    expect(a.rows(`SELECT id FROM role_grants WHERE principal_id = '${a.people.get('guest')}' AND role = 'commenter'`)).toEqual([]);
  });
  it.each<[string, () => unknown]>([
    ['the inviter does not manage people any more', () => { a.db.prepare('DELETE FROM separate_grants WHERE principal_id = ?').run(a.people.get('olga') as string); }],
    ['the inviter does not manage the access any more', () => { a.db.prepare('DELETE FROM role_grants WHERE principal_id = ?').run(a.people.get('olga') as string); }],
    ['the interface is in the trash', () => a.must('ada', 'DELETE', a.inPortal)],
    ['the group is gone', async () => a.must('ada', 'DELETE', `/groups/${(await a.must('ada', 'GET', '/groups')).groups[0].id}`)],
    ['the time is over', () => { a.db.exec("UPDATE account_links SET expires_at = '2020-01-01T00:00:00.000Z'"); }],
  ])('is an unknown link when %s', async (_, happens) => {
    await a.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: a.people.get('olga') }, permission: 'users.manage' });
    await a.signIn('olga');
    await invited(client(), 'olga');
    await happens();
    expect([(await a.look(secret)).status, (await take()).status]).toEqual([404, 404]);
    expect([roles(), groups()]).toEqual([[], []]);
  });
  it('does not bring rights that the inviter lacks, even if the group got them later', async () => {
    await a.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: a.people.get('olga') }, permission: 'users.manage' });
    await a.signIn('olga');
    await invited(client(), 'olga');
    const other = (await a.must('ada', 'POST', `/workspaces/${a.workspaceId}/bases`, { name: 'Other', timeZone: 'UTC' })).id;
    const group = a.rows("SELECT id FROM groups WHERE name = 'Acme'")[0]?.['id'];
    await a.must('ada', 'PUT', `/bases/${other}/access`, { principal: { type: 'group', id: group }, scope: { level: 'base', id: other }, role: 'editor' });
    expect((await take()).status).toBe(404);
    expect(groups()).toEqual([]);
  });
  it('does not change a role that they have, and does not take somebody with more for a client', async () => {
    await invited();
    await a.role('cleo', 'interface', a.portal, 'editor');
    await refused(take(), 'conflict', /another role/);
    expect([roles(), isOpen()]).toEqual([['editor'], true]);
    a.db.exec('DELETE FROM account_links');
    a.db.prepare("UPDATE users SET email = 'c@example.com' WHERE id = ?").run(a.people.get('cleo') as string);
    secret = await a.invite(client());
    a.db.prepare("UPDATE users SET email = 'cleo@example.com' WHERE id = ?").run(a.people.get('cleo') as string);
    await refused(take(), 'conflict', /something else here/);
    expect([roles(), groups(), isOpen()]).toEqual([['editor'], [], true]);
  });
  it('does nothing at all if a part of it fails', async () => {
    await invited(client());
    a.db.exec("CREATE TRIGGER broken BEFORE INSERT ON group_members BEGIN SELECT RAISE(ABORT, 'broken'); END");
    expect((await take()).status).toBe(500);
    expect(isOpen()).toBe(true);
  });
  it('is closed to a suspended account', async () => {
    await invited();
    await a.must('ada', 'PATCH', `/users/${a.people.get('cleo')}`, { suspended: true });
    expect([(await a.look(secret)).status, (await take()).status]).toEqual([404, 401]);
    expect(roles()).toEqual([]);
  });
});
