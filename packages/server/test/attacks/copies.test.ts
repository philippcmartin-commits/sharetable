import { beforeEach, describe, expect, it } from 'vitest';
import { snapshotOffice } from '../moving/snapshotOffice.ts';
import type { SnapshotOffice } from '../moving/snapshotOffice.ts';

let s: SnapshotOffice;
beforeEach(async () => { s = await snapshotOffice(); }, 30_000);
const group = async (name: string): Promise<string> => (await s.must('ada', 'POST', '/groups', { name })).id;
const join = (id: string, who: string) => s.must('ada', 'PATCH', `/groups/${id}`, { add: [s.people.get(who)] });

describe('a restored copy and groups', () => {
  it('stays closed for somebody who joins the closed-out group later', async () => {
    const [staff, interns] = [await group('Staff'), await group('Interns')];
    await s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'group', id: staff }, scope: { level: 'workspace', id: s.workspaceId }, role: 'editor' });
    await s.must('ada', 'PUT', `${s.inBase}/access`, { principal: { type: 'group', id: interns }, scope: { level: 'base', id: s.base }, role: 'none' });
    for (const who of ['old', 'nina']) await s.person(who, null);
    for (const id of [staff, interns]) await join(id, 'old');
    const copy = await s.restore(await s.take());
    for (const id of [staff, interns]) await join(id, 'nina');
    for (const who of ['old', 'nina']) await s.signIn(who);
    const opens = async (who: string, base: string) => (await s.send(who, 'GET', `/bases/${base}`)).status;
    expect({ old: [await opens('old', s.base), await opens('old', copy)], nina: [await opens('nina', s.base), await opens('nina', copy)] }).toEqual({ old: [404, 404], nina: [404, 404] });
  });
  it('stays as small as it was for somebody whose role on the workspace rises after the restore', async () => {
    await s.person('bob', null);
    await s.inWorkspace('bob', 'viewer');
    await s.role('bob', 'base', s.base, 'viewer');
    await s.role('bob', 'table', s.log, 'none');
    const copy = await s.restore(await s.take());
    await s.inWorkspace('bob', 'editor');
    await s.signIn('bob');
    for (const base of [s.base, copy]) {
      const tables = (await s.must('bob', 'GET', `/bases/${base}`)).tables as { id: string; name: string }[];
      expect(tables.map(({ name }) => name)).toEqual(['Tasks']);
      expect((await s.send('bob', 'POST', `/bases/${base}/tables/${tables[0]?.id}/records`, { records: [{ fields: {} }] })).status).toBe(403);
    }
  });
  it('stays open for somebody whose group has no role on the workspace', async () => {
    const helpers = await group('Helpers');
    await s.must('ada', 'PUT', `${s.inBase}/access`, { principal: { type: 'group', id: helpers }, scope: { level: 'base', id: s.base }, role: 'viewer' });
    for (const who of ['member', 'only']) { await s.person(who, null); await join(helpers, who); }
    await s.inWorkspace('member', 'editor');
    const copy = await s.restore(await s.take());
    for (const who of ['member', 'only']) await s.signIn(who);
    expect([(await s.send('member', 'GET', `/bases/${copy}`)).status, (await s.send('only', 'GET', `/bases/${copy}`)).status]).toEqual([200, 404]);
  });
  it('stays closed for somebody whose role on the workspace came after the restore', async () => {
    await s.person('bob', null);
    await s.role('bob', 'base', s.base, 'none');
    const copy = await s.restore(await s.take());
    await s.inWorkspace('bob', 'editor');
    await s.signIn('bob');
    expect([(await s.send('bob', 'GET', `/bases/${s.base}`)).status, (await s.send('bob', 'GET', `/bases/${copy}`)).status]).toEqual([404, 404]);
  });
});
