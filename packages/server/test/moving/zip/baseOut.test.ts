import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { AppError } from '@sharetable/shared';
import type { Id, MoveState } from '@sharetable/shared';
import { openParcel, unzipParcel } from '../../../src/moving/zip/parcel.ts';
import { wizard } from '../files/importing.ts';
import { fullBase } from '../full.ts';
import type { Full } from '../full.ts';
import { filesIn, parcelFolder, withoutIds } from '../parcels.ts';

let s: Full;
let steps: ReturnType<typeof wizard>;
beforeAll(async () => {
  s = await fullBase();
  steps = wizard({ send: (method, path, body) => s.send('ada', method, path, body) }, s.workspaceId);
}, 60_000);

/** Downloads a base as somebody would, and unpacks it here. */
async function out(baseId: string, body: object = {}): Promise<{ zip: Buffer; folder: string; id: string }> {
  const { id } = await s.must('ada', 'POST', `/bases/${baseId}/parcel`, body) as MoveState;
  expect(await steps.over(id)).toMatchObject({ status: 'ready', kind: 'export', baseId, problem: null });
  const answer = await fetch(`${s.running.url}/api/v1/moves/${id}/parcel`, { headers: { cookie: s.cookieOf('ada') } });
  expect(answer.headers.get('content-disposition')).toContain('.zip"');
  const [zip, folder] = [Buffer.from(await answer.arrayBuffer()), parcelFolder()];
  expect(answer.headers.get('content-length')).toBe(String(zip.length));
  writeFileSync(join(folder, 'it.zip'), zip);
  mkdirSync(join(folder, 'in'));
  await unzipParcel(await openParcel(join(folder, 'it.zip')), join(folder, 'in'), () => undefined);
  return { zip, folder: join(folder, 'in'), id };
}

describe('a base as a ZIP file', () => {
  it('is the same after it went out, came in and went out again', async () => {
    const there = await out(s.base);
    const { path, files } = await steps.begin({ 'base.zip': there.zip });
    expect(files).toEqual([expect.objectContaining({ kind: 'parcel', filename: 'base.zip', size: there.zip.length, from: { program: 'ShareTable', readAt: expect.any(String) }, leftCount: 1 })]);
    expect(files[0]).toMatchObject({ counts: { tables: 3, files: filesIn(join(there.folder, 'files')).length } });
    const made = await steps.start(path, { name: 'Second' });
    expect(made).toMatchObject({ status: 'ready', name: 'Second', kind: 'import' });
    const here = await out(made.baseId!);
    const [before, after] = [withoutIds(there.folder), withoutIds(here.folder)];
    expect(before.raw.length).toBeGreaterThan(10_000);
    expect(after.text.replace('"name": "Second"', `"name": "${before.parcel.base.name}"`)).toBe(before.text);
    expect(filesIn(join(here.folder, 'files'))).toHaveLength(filesIn(join(there.folder, 'files')).length);
    // People are found by their address, not by an ID of another server.
    expect((await steps.report(made.baseId!)).left.filter(({ what }) => what === 'person')).toEqual([]);
  }, 30_000);
  it('says inside what it is, and has no secret in it', async () => {
    const { zip, folder } = await out(s.base);
    expect(zip.includes('README.txt')).toBe(true);
    expect(readFileSync(join(folder, 'parcel.json'), 'utf8')).not.toMatch(/password|"token/i);
  });
  it('can leave the files out, and says so', async () => {
    const { zip, folder } = await out(s.base, { withFiles: false });
    expect(filesIn(join(folder, 'files'))).toEqual([]);
    expect(withoutIds(folder).parcel.left).toContainEqual(expect.objectContaining({ what: 'file', why: 'It was asked for without files' }));
    const { path } = await steps.begin({ 'base.zip': zip });
    const { baseId } = await steps.start(path);
    expect((await steps.report(baseId!)).left).toContainEqual(expect.objectContaining({ what: 'file', how: 'missing', why: 'The file is not in the parcel' }));
  });
  it('counts as used storage until it is gone, and is gone when it was kept long enough', async () => {
    const { outgoing } = s.running.parts;
    const { id } = await out(s.base);
    const folder = join(s.folder, 'moving');
    expect(readdirSync(folder).length).toBeGreaterThan(0);
    s.clock.ms += 25 * 3_600_000;
    await s.signIn('ada');
    expect((await s.send('ada', 'GET', `/moves/${id}/parcel`)).status).toBe(404);
    await outgoing.removeOld();
    expect(readdirSync(folder)).toEqual([]);
  });
});
describe('who gets it', () => {
  it('only the person who asked for it, and only with the rights that it takes', async () => {
    await s.person('owner', 'owner');
    const started = async () => (await s.must('owner', 'POST', `/bases/${s.base}/parcel`, {}) as MoveState).id;
    const id = await started();
    const own = wizard({ send: (method, path, body) => s.send('owner', method, path, body) }, s.workspaceId);
    await own.over(id);
    expect((await s.send('ada', 'GET', `/moves/${id}/parcel`)).status).toBe(404);
    // Something is hidden now, and in the file it isn't.
    const role = (given: string) => s.must('ada', 'PUT', `${s.inBase}/access`, { principal: { type: 'user', id: s.running.parts.accounts.data.users.list().find(({ name }) => name === 'owner')!.id }, scope: { level: 'base', id: s.base }, role: given });
    await role('creator');
    await s.signIn('owner');
    expect((await s.send('owner', 'GET', `/moves/${id}/parcel`)).status).toBe(404);
    expect((await s.send('owner', 'POST', `/bases/${s.base}/parcel`, {})).status).toBe(403);
  });
  it('nobody whose right to export was taken away since', async () => {
    await s.person('keeper', null);
    const keeper = s.people.get('keeper')!;
    const permissions = ['record.read', 'record.create', 'record.update', 'record.delete', 'comment.create', 'view.personal', 'view.manage', 'schema.manage', 'interface.edit', 'base.manage', 'access.manage'];
    const role = (await s.must('ada', 'POST', '/roles', { name: 'Keeper', rank: 90, permissions })).id;
    const [principal, scope] = [{ type: 'user', id: keeper }, { level: 'base', id: s.base }];
    await s.must('ada', 'PUT', `${s.inBase}/access`, { principal, scope, role });
    const granted = await s.must('ada', 'PUT', `${s.inBase}/permissions`, { principal, scope, permission: 'export' });
    await s.signIn('keeper');
    const { id } = await s.must('keeper', 'POST', `/bases/${s.base}/parcel`, {}) as MoveState;
    await s.running.parts.moving.settled();
    const download = async (): Promise<number> => (await fetch(`${s.running.url}/api/v1/moves/${id}/parcel`, { headers: { cookie: s.cookieOf('keeper') } })).status;
    expect(await download()).toBe(200);
    await s.must('ada', 'DELETE', `${s.inBase}/permissions/${granted.id}`);
    await s.signIn('keeper');
    expect(await download()).toBe(403);
  });
  it('nobody if the rights are gone before it is finished', async () => {
    const { outgoing, moving } = s.running.parts;
    let isAllowed = true;
    const id = outgoing.start({ baseId: s.base as Id<'base'>, userId: s.ada, withFiles: true, need: () => { if (!isAllowed) throw new AppError('notAllowed', 'Not any more'); } });
    isAllowed = false;
    await moving.settled();
    expect(moving.read(s.ada, id)).toMatchObject({ status: 'failed', problem: 'changed' });
    expect(() => outgoing.find(id)).toThrow(AppError);
  });
});
