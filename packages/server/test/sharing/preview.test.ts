import { beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { agency, is } from './agency.ts';
import type { Agency } from './agency.ts';

let a: Agency;
let page: Id<'page'>;
let acme: string;
const [ACME, BOLT] = ['Acme project', 'Bolt project'];
beforeEach(async () => {
  a = await agency();
  page = await a.projectPage();
  acme = await a.add(a.projects, { [a.title]: ACME, [a.client]: 'Acme' });
  await a.add(a.projects, { [a.title]: BOLT, [a.client]: 'Bolt' });
});
const plan = (role = 'editor') => ({ role, client: a.asClient('Acme') });
const preview = (body: object = plan(), who = 'ada') => a.send(who, 'POST', `${a.sharing}/preview`, body);
const list = () => a.send('ada', 'POST', `${a.records(a.projects)}/list?page=${page}`, {});
const everything = () => ['users', 'groups', 'record_rules', 'role_grants', 'account_links', 'group_members'].map((table) => a.rows(`SELECT count(*) AS n FROM ${table}`)[0]?.['n']);

describe('looking at the page as a client who is not there yet', () => {
  it('shows what they will see, and makes nothing for it', async () => {
    const before = everything();
    expect((await preview()).status).toBe(200);
    const { body } = await list();
    expect([body.head.count, JSON.stringify(body).includes(ACME), JSON.stringify(body).includes(BOLT)]).toEqual([1, true, false]);
    expect((await a.must('ada', 'GET', '/session')).viewingAs).toEqual({ userId: null, baseId: a.base, interfaceId: a.portal, name: expect.any(String) });
    expect((await a.must('ada', 'GET', '/workspaces')).workspaces).toEqual([{ id: a.workspaceId, name: '', permissions: [], bases: [{ id: a.base, name: '', onlyInterfaces: true }] }]);
    expect((await a.send('ada', 'GET', a.inBase)).status).toBe(404);
    expect(everything()).toEqual(before);
  });
  it('is the same as what the client sees afterwards', async () => {
    await preview(plan('commenter'));
    const [previewed, before] = [(await list()).body, (await a.must('ada', 'GET', a.all)).interfaces];
    await a.must('ada', 'DELETE', '/session/view-as');
    await a.accept('Acme', await a.invite({ to: { email: 'acme@example.com' }, ...plan('commenter') }));
    const real = await a.as('Acme').send('POST', `${a.records(a.projects)}/list?page=${page}`, {});
    expect(real.body.records).toEqual(previewed.records);
    // Only what they may do differs, because looking is for reading only.
    expect((await a.as('Acme').send('GET', a.all)).body.interfaces).toEqual([{ ...before[0], permissions: ['record.read', 'comment.create', 'view.personal'] }]);
  });
  it('is for reading only, whatever the role can do', async () => {
    await preview();
    const change = await a.send('ada', 'PATCH', `${a.records(a.projects)}?page=${page}`, { records: [{ id: acme, fields: { [a.title]: 'Mine' } }] });
    expect(change.status).toBe(403);
    expect((await a.send('ada', 'POST', `${a.records(a.projects)}/${acme}/comments?page=${page}`, { text: 'Hello' })).status).toBe(403);
    expect((await a.share('ada', { to: { email: 'acme@example.com' }, ...plan() })).status).toBeGreaterThanOrEqual(400);
    expect((await preview()).status).toBeGreaterThanOrEqual(400);
    expect(a.rows(`SELECT count(*) AS n FROM account_links`)).toEqual([{ n: 0 }]);
  });
  it('ends, and everything is there again', async () => {
    await preview();
    await a.must('ada', 'DELETE', '/session/view-as');
    expect((await a.must('ada', 'GET', '/session')).viewingAs ?? null).toBeNull();
    expect((await a.must('ada', 'POST', `${a.records(a.projects)}/list`, {})).head.count).toBe(2);
  });
  it('ends by itself with the right to it, and shows nothing more', async () => {
    await preview(plan(), 'olga');
    const ask = () => a.send('olga', 'POST', `${a.records(a.projects)}/list?page=${page}`, {});
    expect((await ask()).status).toBe(200);
    const { roles } = await a.must('ada', 'GET', `${a.inBase}/access`);
    await a.must('ada', 'DELETE', `${a.inBase}/access/${roles.find((one: { principal: { id: string } }) => one.principal.id === a.people.get('olga')).id}`);
    expect((await ask()).status).toBeGreaterThanOrEqual(400);
  });
  it('never opens more than whoever looks may see', async () => {
    await a.person('ben', 'viewer');
    expect((await preview(plan(), 'ben')).status).toBe(403);
    expect((await preview(plan(), 'mona')).status).toBe(404);
    expect((await preview(plan(), 'guest')).status).toBe(404);
  });
  it('is in the audit log, without the values of the conditions', async () => {
    await preview({ role: 'viewer', client: { group: { name: 'Acme' }, limits: [{ tableId: a.projects, records: is(a.client, 'Secret Ltd') }] } });
    const [entry] = a.rows("SELECT details FROM audit_log WHERE action = 'previewSharing'");
    expect(JSON.parse(String(entry?.['details']))).toMatchObject({ baseId: a.base, role: 'viewer', limits: [a.projects] });
    expect(String(entry?.['details'])).not.toContain('Secret');
  });
  it('refuses a plan that could not be shared either', async () => {
    await refused(preview({ role: 'viewer', client: { group: { name: 'Acme' }, limits: [{ tableId: a.projects, records: is(a.owner, 'Acme') }] } }), 'invalidValue');
    expect((await a.must('ada', 'GET', '/session')).viewingAs ?? null).toBeNull();
  });
});
