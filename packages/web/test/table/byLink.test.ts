import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { newId } from '@toastable/shared';
import type { BaseDescription, Id, SharedRow } from '@toastable/shared';
import { behindPage } from '../../src/api/door.ts';
import { enterByLink, leaveLink } from '../../src/api/linkWay.ts';
import { forgetHomes, settle } from '../../src/state/homes.ts';
import { Changes, Refused } from '../../src/table/Changes.ts';
import { doomed } from '../../src/table/askDelete.ts';
import { forgetUnsettled, unsettled } from '../../src/table/unsettled.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
const [pageId, tableId, name] = [newId('page'), newId('table'), newId('field')];
/** What the routes for strangers do: one record with each request, and a version instead of a revision. */
let records: Map<string, { value: unknown; revision: number }>;
let asked: { path: string; body: Record<string, unknown> }[];
let refuse: ((path: string, body: Record<string, unknown>) => string | null) | null;
const row = (id: string): SharedRow => { const { value = null, revision = 0 } = records.get(id) ?? {}; return { id, number: 0, revision: 0, createdAt: '', fields: { [name]: value }, version: `${id}@${revision}` } as unknown as SharedRow; };
const ids = Array.from({ length: 3 }, () => newId('record'));
let handle: Id<'base'>;
let baseId: Id<'base'>;
beforeEach(() => {
  forgetUnsettled();
  records = new Map(ids.map((id, index) => [id, { value: `Name ${index}`, revision: 1 }]));
  asked = []; refuse = null;
  vi.stubGlobal('fetch', async (address: string, { body: text }: { body: string }) => {
    const [path, body] = [address.replace('/api/v1/view/', ''), JSON.parse(text)];
    asked.push({ path, body });
    const why = refuse?.(path, body);
    if (why) return Response.json({ error: { code: why, message: why, path: ['records', 0, 'fields', name] } }, { status: 400 });
    const id = body.recordId ?? newId('record');
    const known = records.get(id);
    if (path === 'change' && known && body.version !== `${id}@${known.revision}`) return Response.json({ error: { code: 'conflict', message: 'conflict', path: ['records', 0] } }, { status: 409 });
    if (path === 'delete') { records.delete(id); return Response.json({ ok: true }); }
    if (path !== 'record') records.set(id, { value: body.fields[name], revision: (known?.revision ?? 0) + 1 });
    return Response.json(path === 'record' ? { ...row(id), readAt: 1 } : { record: row(id), readAt: 2 });
  });
  handle = enterByLink({ secret: 'a-secret-that-is-long-enough', pass: null, onDoubt: () => {} });
  baseId = behindPage({ baseId: handle, interfaceId: handle as string as Id<'interface'>, pageId, item: null, isDraft: false });
});
afterEach(() => { leaveLink(handle); forgetHomes(); vi.unstubAllGlobals(); });
const may = (...permissions: string[]): Changes => { settle({ id: baseId, tables: [{ id: tableId, permissions, fields: [] }] } as unknown as BaseDescription); return new Changes({ baseId, tableId }); };
const edits = (value: string) => ids.map((id) => ({ id, fields: { [name]: value } }));
const values = () => [...records.values()].map(({ value }) => value);

it('changes many records one after the other, and takes all of it back with one undo', async () => {
  const changes = may('record.update');
  expect(await changes.edit(edits('New'))).toBe(true);
  expect(asked.filter(({ path }) => path === 'change').map(({ body }) => body['recordId'])).toEqual(ids);
  expect(values()).toEqual(['New', 'New', 'New']);
  await changes.undo();
  expect(values()).toEqual(['Name 0', 'Name 1', 'Name 2']);
  await changes.redo();
  expect(values()).toEqual(['New', 'New', 'New']);
});
it('says which record was refused, and how many are saved', async () => {
  refuse = (path, body) => (path === 'change' && body['recordId'] === ids[1] ? 'invalidValue' : null);
  const error = await may('record.update').edit(edits('New')).catch((failed: unknown) => failed);
  expect(error).toBeInstanceOf(Refused);
  expect(error).toMatchObject({ recordId: ids[1], fieldId: name, saved: 1, total: 3 });
});
it('asks what to do when somebody else was faster, and overwrites nothing by itself', async () => {
  const [id = ''] = ids;
  const changes = may('record.update');
  await changes.edit([{ id, fields: { [name]: 'Mine' } }]);
  records.set(id, { value: 'Theirs', revision: 9 });
  expect(await changes.edit([{ id, fields: { [name]: 'Mine again' }, ifRevision: 2 }])).toBe(false);
  expect([records.get(id)?.value, unsettled.get().conflicts.length]).toEqual(['Theirs', 1]);
  // Whoever says so then writes over what they have seen.
  await unsettled.get().conflicts[0]?.saveMine();
  expect(records.get(id)?.value).toBe('Mine again');
});
it('offers to take back a new record only to those who may delete it', async () => {
  const [adding, deleting] = [may('record.create'), may('record.create', 'record.delete')];
  await deleting.create([{ [name]: 'Fence' }]);
  expect(deleting.state.get().undo).toHaveLength(1);
  const again = may('record.create');
  await again.create([{ [name]: 'Gate' }]);
  expect([again.state.get().undo, adding.canBringBack]).toEqual([[], false]);
  const gone = deleting.remove([ids[0] ?? '']);
  doomed.get()?.answer(true);
  expect([await gone, records.has(ids[0] ?? '')]).toEqual([true, false]);
});
