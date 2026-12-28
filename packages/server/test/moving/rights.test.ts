import { beforeEach, describe, expect, it } from 'vitest';
import { hourly } from '../../src/app/jobs.ts';
import { refused } from '../automationApi/office.ts';
import { when } from '../pages/studio.ts';
import { snapshotOffice } from './snapshotOffice.ts';
import type { SnapshotOffice } from './snapshotOffice.ts';

const DAY = 86_400_000;
let s: SnapshotOffice;
beforeEach(async () => { s = await snapshotOffice(); }, 30_000);
const names = async (base: string, who: string): Promise<string[]> => (await s.must(who, 'GET', `/bases/${base}`)).tables.map((table: { name: string }) => table.name);
const fieldsOf = async (base: string, table: string, who: string): Promise<string[]> => ((await s.tableIn(base, table, who))?.fields ?? []).map((field) => field.name);
const everything = async (who: string, id: string): Promise<(string | undefined)[]> => Promise.all([
  s.send(who, 'GET', s.all), s.send(who, 'POST', s.all, { name: 'Mine' }), s.send(who, 'POST', `${s.all}/${id}/restore`, {}), s.send(who, 'DELETE', `${s.all}/${id}`),
].map(async (reply) => (await reply).code));

describe('who may use snapshots', () => {
  it('only somebody from whom nothing is hidden, whatever else they manage', async () => {
    const id = await s.take();
    await s.person('bob', 'owner');
    await s.role('bob', 'table', s.log, 'none');
    expect(await everything('bob', id)).toEqual(['notAllowed', 'notAllowed', 'notAllowed', 'notAllowed']);
    await s.role('bob', 'table', s.log, 'viewer');
    await s.fieldRule('bob', s.entry, 'hidden');
    expect(await everything('bob', id)).toEqual(['notAllowed', 'notAllowed', 'notAllowed', 'notAllowed']);
    await s.fieldRule('bob', s.entry, 'readOnly');
    expect((await s.send('bob', 'GET', s.all)).status).toBe(200);
    await s.recordRule('bob', s.log, when(s.entry, 'isNotEmpty'));
    expect(await everything('bob', id)).toEqual(['notAllowed', 'notAllowed', 'notAllowed', 'notAllowed']);
    expect(s.db.prepare('SELECT count(*) AS n FROM moves').get()).toEqual({ n: 1 });
  });
  it('and the base says so, together with whether there is a report', async () => {
    const said = async (who: string, base: string = s.base): Promise<unknown[]> => { const { whole, arrived } = await s.must(who, 'GET', `/bases/${base}`); return [whole, arrived]; };
    await s.person('bob', 'owner');
    await s.person('eve', 'editor');
    expect([await said('ada'), await said('bob'), await said('eve')]).toEqual([[true, undefined], [true, undefined], [undefined, undefined]]);
    await s.fieldRule('bob', s.entry, 'hidden');
    // Rules only bind an Owner who has less on the table.
    await s.role('bob', 'table', s.log, 'viewer');
    expect(await said('bob')).toEqual([undefined, undefined]);
    await s.fieldRule('bob', s.entry, 'readOnly');
    expect(await said('bob')).toEqual([true, undefined]);
    await s.recordRule('bob', s.log, when(s.entry, 'isNotEmpty'));
    expect(await said('bob')).toEqual([undefined, undefined]);

    await s.inWorkspace('eve', 'editor');
    await s.signIn('eve');
    const copy = await s.restore(await s.take());
    expect([await said('ada', copy), await said('eve', copy)]).toEqual([[true, true], [undefined, undefined]]);
    await refused(s.send('eve', 'GET', `/bases/${copy}/arrival`), 'notAllowed');
  });
  it('nobody while looking at the base as somebody else', async () => {
    const id = await s.take();
    await s.person('bob', 'owner');
    await s.must('ada', 'POST', `${s.inBase}/view-as`, { userId: s.people.get('bob') });
    expect((await everything('ada', id)).slice(1)).toEqual(['notAllowed', 'notAllowed', 'notAllowed']);
  });
  it('restoring needs the right to make a base next to it', async () => {
    const id = await s.take();
    await s.person('bob', 'owner');
    await refused(s.send('bob', 'POST', `${s.all}/${id}/restore`, {}), 'notAllowed', 'make a base');
    await s.inWorkspace('bob', 'owner');
    await s.signIn('bob');
    const copy = await s.restore(id, 'bob');
    expect(s.db.prepare("SELECT principal_id, role FROM role_grants WHERE scope_id = ?").all(copy)).toEqual([{ principal_id: s.people.get('bob'), role: 'owner' }]);
  });
  it('what somebody started is unknown to everybody else', async () => {
    await s.person('bob', 'owner');
    const move = await s.must('ada', 'POST', s.all, { name: 'Mine' });
    await s.settled();
    await refused(s.send('bob', 'GET', `/moves/${move.id}`), 'notFound');
    await refused(s.send('bob', 'POST', `/moves/${move.id}/stop`), 'notFound');
    expect((await s.must('bob', 'GET', `/workspaces/${s.workspaceId}/moves`)).moves).toEqual([]);
    expect((await s.must('ada', 'GET', `/workspaces/${s.workspaceId}/moves`)).moves).toMatchObject([{ id: move.id, status: 'ready' }]);
  });
});

describe('a copy opens nothing that is closed in the old base', () => {
  it('for people who have a role on the workspace and less inside', async () => {
    const id = await s.take();
    // All of this came after the snapshot, so it counts as it is today.
    for (const who of ['closed', 'reader', 'noLog', 'alone', 'usual']) await s.person(who, null);
    for (const who of ['closed', 'reader', 'noLog', 'usual']) await s.inWorkspace(who, 'editor');
    await s.role('closed', 'base', s.base, 'none');
    await s.role('reader', 'base', s.base, 'viewer');
    await s.role('noLog', 'table', s.log, 'none');
    await s.role('alone', 'base', s.base, 'editor');
    await s.signIn('usual');
    const copy = await s.restore(id);

    await refused(s.send('closed', 'GET', `/bases/${copy}`), 'notFound');
    await refused(s.send('alone', 'GET', `/bases/${copy}`), 'notFound');
    expect(await names(copy, 'usual')).toEqual(['Tasks', 'Log']);
    expect(await names(copy, 'noLog')).toEqual(['Tasks']);
    const tasks = (await s.tableIn(copy, 'Tasks'))!.id;
    const write = (who: string) => s.send(who, 'POST', `/bases/${copy}/tables/${tasks}/records`, { records: [{ fields: {} }] });
    expect((await write('usual')).status).toBe(200);
    await refused(write('reader'), 'notAllowed');
  });
  it('and gives nobody more than the workspace does', async () => {
    const id = await s.take();
    await s.person('bob', 'owner');
    await s.inWorkspace('bob', 'viewer');
    await s.signIn('bob');
    const copy = await s.restore(id);
    const tasks = (await s.tableIn(copy, 'Tasks'))!.id;
    expect(await names(copy, 'bob')).toEqual(['Tasks', 'Log']);
    await refused(s.send('bob', 'POST', `/bases/${copy}/tables/${tasks}/records`, { records: [{ fields: {} }] }), 'notAllowed');
  });
  it('for a table that is open inside of a closed base', async () => {
    await s.person('bob', null);
    await s.inWorkspace('bob', 'editor');
    await s.role('bob', 'base', s.base, 'none');
    await s.role('bob', 'table', s.tasks, 'viewer');
    await s.signIn('bob');
    const copy = await s.restore(await s.take());
    expect(await names(copy, 'bob')).toEqual(['Tasks']);
    const tasks = (await s.tableIn(copy, 'Tasks'))!.id;
    await refused(s.send('bob', 'POST', `/bases/${copy}/tables/${tasks}/records`, { records: [{ fields: {} }] }), 'notAllowed');
  });
  it('through a rule that names a role', async () => {
    const role = (await s.must('ada', 'POST', '/roles', { name: 'Guest', rank: 30, permissions: ['record.read', 'view.personal'] })).id as string;
    for (const who of ['same', 'more', 'usual']) { await s.person(who, null); await s.inWorkspace(who, 'viewer'); }
    // The same permissions as on the workspace, and more than there: both roles are closed out of a field.
    await s.role('same', 'base', s.base, role);
    await s.role('more', 'base', s.base, 'editor');
    for (const id of [role, 'editor']) await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'role', id }, fieldId: s.notes, access: 'hidden' });
    for (const who of ['same', 'more', 'usual']) await s.signIn(who);
    expect(await fieldsOf(s.base, 'Tasks', 'more')).toEqual(['Name', 'Hours', 'Status']);
    const copy = await s.restore(await s.take());
    expect(await fieldsOf(copy, 'Tasks', 'same')).toEqual(['Name', 'Hours', 'Status']);
    expect(await fieldsOf(copy, 'Tasks', 'usual')).toEqual(['Name', 'Notes', 'Hours', 'Status']);
    // As Editor they would get more than the workspace gives them, as Viewer they would see the field.
    await refused(s.send('more', 'GET', `/bases/${copy}`), 'notFound');
  });
  it('with the rules of today', async () => {
    await s.person('bob', null);
    await s.inWorkspace('bob', 'editor');
    await s.signIn('bob');
    await s.fieldRule('bob', s.notes, 'hidden');
    await s.add(s.tasks, { [s.name]: 'Open', [s.hours]: 1 });
    await s.add(s.tasks, { [s.name]: 'Secret', [s.hours]: 2 });
    const id = await s.take();
    await s.fieldRule('bob', s.notes, 'readOnly');
    await s.fieldRule('bob', s.hours, 'hidden');
    await s.recordRule('bob', s.tasks, when(s.name, 'is', 'Open'));
    const copy = await s.restore(id);
    expect(await fieldsOf(copy, 'Tasks', 'bob')).toEqual(['Name', 'Notes', 'Status']);
    const tasks = (await s.tableIn(copy, 'Tasks'))!.id;
    const { records } = await s.must('bob', 'POST', `/bases/${copy}/tables/${tasks}/records/query`, {});
    expect(records).toHaveLength(1);
  });
  it('and with those from then for what was deleted for good since', async () => {
    await s.person('bob', null);
    await s.inWorkspace('bob', 'editor');
    await s.fieldRule('bob', s.hours, 'hidden');
    await s.role('bob', 'table', s.log, 'none');
    const id = await s.take();
    await s.remove(s.tasks, s.hours);
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${s.log}`);
    await s.later(31 * DAY);
    await hourly(s.running.parts, (job, error) => { throw new Error(job, { cause: error }); });
    expect(s.db.prepare('SELECT (SELECT count(*) FROM fields WHERE id = ?) + (SELECT count(*) FROM tables WHERE id = ?) AS n').get(s.hours, s.log)).toEqual({ n: 0 });
    await s.signIn('bob');
    const copy = await s.restore(id);
    expect(await fieldsOf(copy, 'Tasks', 'ada')).toEqual(['Name', 'Notes', 'Hours', 'Status']);
    expect(await fieldsOf(copy, 'Tasks', 'bob')).toEqual(['Name', 'Notes', 'Status']);
    expect(await names(copy, 'bob')).toEqual(['Tasks']);
  });
  it('not even to whoever restores it, for what is in the trash meanwhile', async () => {
    await s.person('bob', 'owner');
    await s.inWorkspace('bob', 'owner');
    await s.role('bob', 'table', s.log, 'none');
    // Rules only bind an Owner who has less on the table.
    await s.role('bob', 'table', s.tasks, 'viewer');
    await s.fieldRule('bob', s.hours, 'hidden');
    const id = await s.take();
    await refused(s.send('bob', 'POST', `${s.all}/${id}/restore`, {}), 'notAllowed');
    await s.must('ada', 'DELETE', `${s.inBase}/tables/${s.log}`);
    await s.remove(s.tasks, s.hours);
    // Now nothing of the base is hidden from Bob any more, but the snapshot is older.
    const copy = await s.restore(id, 'bob');
    expect(await names(copy, 'bob')).toEqual(['Tasks']);
    expect(await fieldsOf(copy, 'Tasks', 'bob')).toEqual(['Name', 'Notes', 'Status']);
    expect(await names(copy, 'ada')).toEqual(['Tasks', 'Log']);
  });
});
