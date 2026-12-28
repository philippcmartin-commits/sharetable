import type { Id, MoveState } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { packed } from './parcels.ts';
import { snapshotOffice } from './snapshotOffice.ts';
import type { SnapshotOffice } from './snapshotOffice.ts';
import { join } from 'node:path';

let s: SnapshotOffice;
let ada: Id<'user'>;
let folder: string;
beforeEach(async () => {
  s = await snapshotOffice();
  ada = s.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'] as Id<'user'>;
  ({ folder } = await packed(s.db, s.base as Id<'base'>, join(s.folder, 'attachments')));
}, 30_000);

/** An import whose reading waits until the test lets it go on. */
function held(workspaceId = s.workspaceId, over?: () => Promise<void>) {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { id, done } = s.running.parts.moving.unpack({
    async from(progress) { await promise; progress.check(); return folder; },
    workspaceId: workspaceId as Id<'workspace'>, userId: ada, name: 'Moved in', people: { match: 'names' }, need: () => undefined, ...(over ? { over } : {}),
  });
  return { id, done, go: resolve };
}
const state = (id: string): Promise<MoveState> => s.must('ada', 'GET', `/moves/${id}`);
const workspace = async (name: string): Promise<string> => (await s.must('ada', 'POST', '/workspaces', { name })).id;
const bases = (): number => Number(s.db.prepare('SELECT count(*) AS n FROM bases').get()?.['n']);

describe('moves', () => {
  it('come one after the other in a workspace, and two at once in all', async () => {
    const [second, third] = [await workspace('Second'), await workspace('Third')];
    const [a, b, c, d] = [held(), held(), held(second), held(third)];
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    const statuses = async () => Promise.all([a, b, c, d].map(async ({ id }) => (await state(id)).status));
    expect(await statuses()).toEqual(['running', 'waiting', 'running', 'waiting']);
    c.go();
    expect(await c.done).toBeNull();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    // The other one of the first workspace came earlier, but its turn is not there yet.
    expect(await statuses()).toEqual(['running', 'waiting', 'ready', 'running']);
    a.go();
    expect(await a.done).toBeNull();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(await statuses()).toEqual(['ready', 'running', 'ready', 'running']);
    b.go(); d.go();
    expect(await Promise.all([b.done, d.done])).toEqual([null, null]);
  });
  it('can be stopped while they wait and while they run', async () => {
    const before = bases();
    let isOver = 0;
    const over = () => { isOver += 1; return Promise.resolve(); };
    const [a, b] = [held(undefined, over), held(undefined, over)];
    expect(await s.must('ada', 'POST', `/moves/${b.id}/stop`)).toMatchObject({ status: 'stopped', baseId: null });
    await s.must('ada', 'POST', `/moves/${a.id}/stop`);
    a.go();
    expect(await Promise.all([a.done, b.done])).toEqual(['stopped', 'stopped']);
    expect([bases(), isOver]).toEqual([before, 2]);
    expect(await state(a.id)).toMatchObject({ status: 'stopped', finishedAt: expect.any(String) });
    // One that is over stays as it is.
    expect(await s.must('ada', 'POST', `/moves/${a.id}/stop`)).toMatchObject({ status: 'stopped' });
  });
  it('make no base for somebody who lost the right meanwhile', async () => {
    await s.person('bob', 'owner');
    await s.inWorkspace('bob', 'owner');
    await s.signIn('bob');
    const id = await s.take();
    const before = bases();
    const first = held();
    const move = await s.must('bob', 'POST', `${s.all}/${id}/restore`, {});
    const taking = await s.must('bob', 'POST', s.all, { name: 'Too late' });
    await s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'user', id: s.people.get('bob') }, scope: { level: 'workspace', id: s.workspaceId }, role: 'viewer' });
    await s.role('bob', 'base', s.base, 'editor');
    first.go();
    await s.settled();
    expect(await s.must('bob', 'GET', `/moves/${move.id}`)).toMatchObject({ status: 'failed', problem: 'changed', baseId: null });
    expect(await s.must('bob', 'GET', `/moves/${taking.id}`)).toMatchObject({ status: 'failed', problem: 'changed', snapshotId: null });
    expect(bases()).toBe(before + 1);
    expect(s.db.prepare('SELECT count(*) AS n FROM snapshots').get()).toEqual({ n: 1 });
  });
  it('say how far they are, but not which base it will be', async () => {
    const one = held();
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(await state(one.id)).toMatchObject({ kind: 'import', name: 'Moved in', status: 'running', phase: 'reading', baseId: null, problem: null });
    one.go();
    await one.done;
    expect(await state(one.id)).toMatchObject({ status: 'ready', phase: null, baseId: expect.stringMatching(/^app/) });
  });
});
