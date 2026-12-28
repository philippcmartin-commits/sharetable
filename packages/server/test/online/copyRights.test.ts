import { beforeEach, describe, expect, it } from 'vitest';
import type { MoveState } from '@sharetable/shared';
import { snapshotOffice } from '../moving/snapshotOffice.ts';
import type { SnapshotOffice } from '../moving/snapshotOffice.ts';

/** Everything that copying asks for, and none of the rights that are given one by one. */
const LEADER = { name: 'Team lead', rank: 85, permissions: ['record.read', 'record.create', 'record.update', 'record.delete', 'comment.create', 'view.personal', 'view.manage', 'schema.manage', 'interface.edit', 'base.manage', 'access.manage'] };
let s: SnapshotOffice;
beforeEach(async () => {
  s = await snapshotOffice();
  const { id } = await s.must('ada', 'POST', '/roles', LEADER);
  await s.person('bob', null);
  await s.inWorkspace('bob', id);
  await s.signIn('bob');
  await s.add(s.tasks, { [s.name]: 'Invented price list' });
}, 30_000);
const exportOf = async (baseId: string, tableId: string) => (await s.send('bob', 'POST', `/bases/${baseId}/tables/${tableId}/exports`, { viewId: null })).status;

describe('whoever may copy a base, but not take its data out as a file', () => {
  it('can’t give themselves that right in the original', async () => {
    expect(await exportOf(s.base, s.tasks)).toBe(403);
    const grant = { principal: { type: 'user', id: s.people.get('bob') }, scope: { level: 'base', id: s.base } };
    expect((await s.send('bob', 'PUT', `${s.inBase}/permissions`, { ...grant, permission: 'export' })).status).toBe(403);
    expect((await s.send('bob', 'PUT', `${s.inBase}/access`, { ...grant, role: 'owner' })).status).toBe(403);
  });
  it('can’t do it in a duplicate either', async () => {
    const { id } = await s.must('bob', 'POST', `${s.inBase}/duplicate`, {});
    await s.settled();
    const move: MoveState = await s.must('bob', 'GET', `/moves/${id}`);
    const table = await s.tableIn(move.baseId!, 'Tasks', 'bob');
    expect(await exportOf(move.baseId!, table!.id)).toBe(403);
  });
  it('can’t do it in a restored snapshot either', async () => {
    const copy = await s.restore(await s.take('Before', 'bob'), 'bob');
    const table = await s.tableIn(copy, 'Tasks', 'bob');
    expect(await exportOf(copy, table!.id)).toBe(403);
  });
});
