import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { MINUTE, auditOf, grantInstallation } from '../accounts/world.ts';
import { baseId, p, tables } from '../records/fixture.ts';
import { contentSite } from './contentSite.ts';
import type { ContentSite, Member } from './contentSite.ts';

const base = `/api/v1/bases/${baseId}`;
const user = (id: Id<'user'>) => ({ type: 'user', id }) as const;
const onBase = { level: 'base', id: baseId } as const;
const workspaceOf = (s: ContentSite) => String(s.w.db.prepare('SELECT workspace_id AS id FROM bases WHERE id = ?').get(baseId)?.['id']);
const works = async (someone: Member) => (await someone.send('GET', '/api/v1/session')).status === 200;

it('giving and taking a role: listed, written down, only taking signs the person out, and connections are told', async () => {
  const s = await contentSite();
  const [olga, eve] = [await s.member('Olga', 'owner'), await s.member('Eve', null)];
  const given = await olga.send('PUT', `${base}/access`, { principal: user(eve.id), scope: onBase, role: 'editor' });
  expect(given).toMatchObject({ status: 200, body: { id: expect.stringMatching(/^gra/) } });
  expect([await works(eve), await works(olga)]).toEqual([true, true]);
  expect(s.told.count).toBe(1);
  expect((await olga.send('GET', `${base}/access`)).body.roles).toContainEqual({ id: given.body.id, principal: user(eve.id), scope: onBase, role: 'editor' });
  expect(auditOf(s.w, 'grantRole')).toMatchObject([{ userId: olga.id, details: { result: 'done', role: 'editor', id: given.body.id } }]);
  expect((await olga.send('DELETE', `${base}/access/${given.body.id}`)).status).toBe(200);
  expect([await works(eve), await works(olga)]).toEqual([false, true]);
  expect((await olga.send('GET', `${base}/access`)).body.roles).toHaveLength(1);
  expect(auditOf(s.w, 'revokeRole')).toMatchObject([{ targetId: given.body.id, details: { result: 'done' } }]);
});
it('whoever changes their own role stays signed in here', async () => {
  const s = await contentSite();
  const olga = await s.member('Olga', 'owner');
  expect((await olga.send('PUT', `${base}/access`, { principal: user(olga.id), scope: onBase, role: 'owner' })).status).toBe(200);
  expect(await works(olga)).toBe(true);
});
it('a refused change leaves nothing behind but one entry in the log', async () => {
  const s = await contentSite();
  const [olga, cleo, eve] = [await s.member('Olga', 'owner'), await s.member('Cleo', 'creator'), await s.member('Eve', 'viewer')];
  const body = { principal: user(eve.id), scope: onBase, role: 'owner' };
  expect((await cleo.send('PUT', `${base}/access`, body)).code).toBe('notAllowed');
  expect((await olga.send('PUT', `${base}/access`, { ...body, scope: { level: 'table', id: newId('table') } })).code).toBe('notFound');
  expect([await works(eve), s.told.count]).toEqual([true, 0]);
  expect(auditOf(s.w, 'grantRole').map(({ userId, details }) => [userId, details['result']])).toEqual([[olga.id, 'failed'], [cleo.id, 'failed']]);
  expect((await olga.send('GET', `${base}/access`)).body.roles).toHaveLength(3);
});
it('changes need the password again after a while', async () => {
  const s = await contentSite();
  const [olga, eve] = [await s.member('Olga', 'owner'), await s.member('Eve', null)];
  s.w.wait(25 * MINUTE);
  const requests: [string, string, unknown][] = [
    ['PUT', `${base}/access`, { principal: user(eve.id), scope: onBase, role: 'viewer' }], ['PUT', `${base}/permissions`, { principal: user(eve.id), scope: onBase, permission: 'export' }],
    ['PUT', `${base}/field-rules`, { principal: { type: 'everyone' }, fieldId: p.budget, access: 'hidden' }], ['DELETE', `${base}/rules/${newId('rule')}`, undefined],
  ];
  for (const [method, path, body] of requests) expect((await olga.send(method, path, body)).code, path).toBe('passwordNeeded');
});
it('rules count at once, nobody is signed out, and the log has no values from the filter', async () => {
  const s = await contentSite();
  const [olga, vera] = [await s.member('Olga', 'owner'), await s.member('Vera', 'viewer')];
  const field = await olga.send('PUT', `${base}/field-rules`, { principal: { type: 'everyone' }, fieldId: p.budget, access: 'hidden' });
  const filter = { match: 'all', items: [{ fieldId: p.name, operator: 'contains', value: 'Topsecret' }] };
  const record = await olga.send('PUT', `${base}/record-rules`, { principal: { type: 'everyone' }, tableId: tables.projects, records: filter });
  expect([field.status, record.status, s.told.count, await works(vera)]).toEqual([200, 200, 2, true]);
  expect(JSON.stringify(s.w.accounts.data.audit.read({}, 100))).not.toContain('Topsecret');
  const explained = await olga.send('POST', `${base}/access/explain`, { userId: vera.id, target: { fieldId: p.budget } });
  expect(explained.body.field).toMatchObject({ access: 'hidden', reasons: [{ grantId: field.body.id }] });
  const [seen, unseen] = [s.create(tables.projects, { [p.name]: 'A Topsecret house' }), s.create(tables.projects, { [p.name]: 'Garden' })];
  const allowed = async (recordId: string) => (await olga.send('POST', `${base}/access/explain`, { userId: vera.id, target: { recordId } })).body.record.allowed;
  expect([await allowed(seen), await allowed(unseen)]).toEqual([true, false]);
  expect((await olga.send('GET', `${base}/access`)).body).toMatchObject({ fieldRules: [{ id: field.body.id }], recordRules: [{ id: record.body.id, records: filter }] });
  expect((await olga.send('DELETE', `${base}/rules/${record.body.id}`)).status).toBe(200);
  expect([await allowed(unseen), await works(vera)]).toEqual([true, true]);
});
it('lists of people: names without addresses, and only those who work in the base', async () => {
  const s = await contentSite();
  const [olga, vera, sam] = [await s.member('Olga', 'owner'), await s.member('Vera', 'viewer'), await s.member('Sam', null)];
  const names = async (someone: Member) => (await someone.send('GET', `${base}/people`)).body.users?.map((one: { name: string }) => one.name);
  s.w.db.prepare("INSERT INTO groups (id, name, created_at) VALUES (?, 'Clients', 't')").run(newId('group'));
  expect((await olga.send('GET', `${base}/people`)).body.groups).toMatchObject([{ name: 'Clients' }]);
  expect(await names(olga)).toEqual(['Ada', 'Ben', 'Olga', 'Sam', 'Vera']);
  expect(await names(vera)).toEqual(['Olga', 'Vera']);
  expect((await sam.send('GET', `${base}/people`)).code).toBe('notFound');
  expect((await vera.send('GET', `${base}/people`)).body.groups).toEqual([]);
  expect((await olga.send('GET', `${base}/people`)).text).not.toContain('example.com');
  expect((await olga.send('GET', `/api/v1/workspaces/${workspaceOf(s)}/people`)).code).toBe('notFound');
});
it('someone who only has a role on a table or an interface', async () => {
  const s = await contentSite();
  const give = (id: string, level: string, scope: string) => s.w.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, ?, ?, 'viewer', 't')").run(newId('grant'), id, level, scope);
  const [tom, ina, vera] = [await s.member('Tom', null), await s.member('Ina', null), await s.member('Vera', 'viewer')];
  const page = newId('interface');
  s.w.db.prepare("INSERT INTO interfaces (id, base_id, name, position, created_at) VALUES (?, ?, 'Portal', 1, 't')").run(page, baseId);
  give(tom.id, 'table', tables.projects);
  give(ina.id, 'interface', page);
  for (const someone of [tom, vera]) expect((await someone.send('GET', `${base}/people`)).body.users.map((one: { name: string }) => one.name)).toEqual(['Tom', 'Vera']);
  expect((await ina.send('GET', `${base}/people`)).code).toBe('notFound');
});
it('roles and rights of the installation', async () => {
  const s = await contentSite();
  const [ada, eve] = [await s.member('Uma', 'owner'), await s.member('Eve', 'viewer')];
  const role = { name: 'Reader', rank: 15, permissions: ['record.read'] };
  expect((await ada.send('POST', '/api/v1/roles', role)).code).toBe('notAllowed');
  grantInstallation(s.w, ada.id, 'users.manage');
  const made = await ada.send('POST', '/api/v1/roles', role);
  expect((await eve.send('GET', '/api/v1/roles')).body.roles).toContainEqual({ ...role, id: made.body.id, builtIn: false });
  expect((await eve.send('GET', '/api/v1/roles')).body.roles).toHaveLength(7);
  expect((await ada.send('PUT', `/api/v1/roles/${made.body.id}`, { ...role, name: 'Guest' })).status).toBe(200);
  expect((await ada.send('DELETE', `/api/v1/roles/${made.body.id}`)).status).toBe(200);
  expect((await eve.send('GET', '/api/v1/installation-permissions')).code).toBe('notAllowed');
  const given = await ada.send('PUT', '/api/v1/installation-permissions', { principal: user(eve.id), permission: 'users.manage' });
  expect((await ada.send('GET', '/api/v1/installation-permissions')).body.permissions).toContainEqual({ id: given.body.id, principal: user(eve.id), permission: 'users.manage' });
  expect((await ada.send('PUT', '/api/v1/installation-permissions', { principal: user(eve.id), permission: 'settings.manage' })).code).toBe('notAllowed');
  expect((await ada.send('DELETE', `/api/v1/installation-permissions/${given.body.id}`)).status).toBe(200);
});
