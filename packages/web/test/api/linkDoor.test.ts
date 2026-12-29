import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import { call } from '../../src/api/call.ts';
import { behindPage, isBehindPage } from '../../src/api/door.ts';
import { isByLink, mostAtOnce } from '../../src/api/linkDoor.ts';
import { enterByLink, leaveLink } from '../../src/api/linkWay.ts';

const [pageId, tableId, recordId, fieldId] = [newId('page'), newId('table'), newId('record'), newId('field')];
const SECRET = 'a-secret-that-is-long-enough';
interface Sent { url: string; body: unknown }
function server(answer: (sent: Sent) => Response = () => Response.json({ name: 'Projects', records: [] })): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', async (url: string, { body }: { body?: string } = {}) => { const one = { url, body: body === undefined ? undefined : JSON.parse(body) as unknown }; sent.push(one); return answer(one); });
  return sent;
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('a link as the way to a page', () => {
  it('asks the routes for strangers, with the secret in the body and never in an address', async () => {
    const sent = server();
    const handle = enterByLink({ secret: SECRET, pass: 'for the password', onDoubt: () => {} });
    const interfaceId = handle as string as Id<'interface'>;
    const door = (item: number | null): Id<'base'> => behindPage({ baseId: handle, interfaceId, pageId, item, isDraft: false });
    expect([isByLink(handle), isByLink(door(3)), isBehindPage(door(3)), isByLink(newId('base'))]).toEqual([true, true, true, false]);
    // Whatever shows the page asks for its records by these two again.
    expect(await call('readPage', { params: { baseId: handle, interfaceId, pageId } })).toMatchObject({ name: 'Projects', baseId: handle, interfaceId: handle });
    await call('readPageCode', { params: { baseId: handle, interfaceId, pageId }, query: {} });
    await call('readItem', { params: { baseId: handle, interfaceId, pageId, item: '2' }, body: {} });
    await call('listRecords', { params: { baseId: door(null), tableId }, body: { fields: [] } });
    await call('readRecord', { params: { baseId: door(4), tableId, recordId } });
    const known = { secret: SECRET, pass: 'for the password', pageId };
    expect(sent).toEqual([
      { url: '/api/v1/view/page', body: known }, { url: '/api/v1/view/code', body: known }, { url: '/api/v1/view/item', body: { ...known, item: 2, asked: {} } },
      { url: '/api/v1/view/records', body: { ...known, tableId, asked: { fields: [] } } }, { url: '/api/v1/view/record', body: { ...known, item: 4, tableId, recordId } },
    ]);
  });
  it('sends nothing else, whatever somebody forgets, and nothing after it was left', async () => {
    const sent = server();
    const handle = enterByLink({ secret: SECRET, pass: null, onDoubt: () => {} });
    const params = { baseId: behindPage({ baseId: handle, interfaceId: handle as string as Id<'interface'>, pageId, item: null, isDraft: false }), tableId };
    for (const ask of [() => call('peopleInBase', { params }), () => call('recordHistory', { params: { ...params, recordId }, query: {} }), () => call('listComments', { params: { ...params, recordId }, query: {} }),
      () => call('updateRecords', { params, body: { records: [] } }), () => call('restore', { params, body: { ids: [recordId] } }), () => call('duplicateRecords', { params, body: { ids: [recordId] } }),
      () => call('deleteRecords', { params, body: { ids: [recordId, newId('record')] } }), () => call('createRecords', { params, body: { records: [{ fields: {} }, { fields: {} }] } }), () => call('readBase', { params })]) await expect(ask()).rejects.toMatchObject({ code: 'notAllowed' });
    leaveLink(handle);
    await expect(call('listRecords', { params, body: {} })).rejects.toMatchObject({ code: 'notAllowed' });
    expect(sent).toEqual([]);
  });
  it('has a doubt when something isn\'t there any more, and only then', async () => {
    let code = 'notFound';
    server(() => Response.json({ error: { code, message: 'No' } }, { status: 400 }));
    const onDoubt = vi.fn();
    const handle = enterByLink({ secret: SECRET, pass: null, onDoubt });
    const params = { baseId: handle, interfaceId: handle as string as Id<'interface'>, pageId };
    await expect(call('readPage', { params })).rejects.toMatchObject({ code: 'notFound' });
    expect(onDoubt).toHaveBeenCalledTimes(1);
    code = 'tooManyRequests';
    await expect(call('readPage', { params })).rejects.toMatchObject({ code });
    expect(onDoubt).toHaveBeenCalledTimes(1);
  });
});

describe('changing something with a link', () => {
  /** A server with one record, which seals its revision anew at each reading. */
  function shared(first: unknown = 'Roof') {
    const now = { value: first, readings: 0 };
    const row = () => ({ id: recordId, number: 0, revision: 0, createdAt: '', fields: { [fieldId]: now.value }, version: `v${++now.readings}` });
    const sent = server(({ url, body }) => {
      if (url.endsWith('/records')) return Response.json({ head: null, start: 0, records: [row(), null], colors: [], readAt: 1 });
      if (url.endsWith('/record')) return Response.json({ ...row(), readAt: 1 });
      if (url.endsWith('/choices')) return Response.json({ choices: [], more: false });
      if (url.endsWith('/delete')) return Response.json({ ok: true });
      now.value = (body as { fields: Record<string, unknown> }).fields[fieldId];
      return Response.json({ record: now.value === 'gone' ? null : row(), readAt: 2 });
    });
    const onWritten = vi.fn();
    const handle = enterByLink({ secret: SECRET, pass: null, onDoubt: () => {}, onWritten });
    const interfaceId = handle as string as Id<'interface'>;
    const params = { baseId: behindPage({ baseId: handle, interfaceId, pageId, item: null, isDraft: false }), tableId };
    const read = () => call('readRecord', { params: { ...params, recordId } });
    const change = (value: unknown, ifRevision?: number) => call('updateRecords', { params, body: { records: [{ id: recordId, fields: { [fieldId]: value }, ...(ifRevision === undefined ? {} : { ifRevision }) }] } });
    return { sent, now, onWritten, params, interfaceId, read, change };
  }
  const known = { secret: SECRET, pageId, tableId };

  it('sends one record with each request, with the version that stands for the number it was read with', async () => {
    const { sent, onWritten, params, read, change } = shared();
    expect([mostAtOnce(params.baseId), mostAtOnce(newId('base'))]).toEqual([1, 50]);
    const { records: [first, gone] } = await call('listRecords', { params, body: {} });
    expect([first?.revision, gone, first && 'version' in first]).toEqual([1, null, false]);
    const { records: [changed] } = await change('Door', first?.revision);
    expect(changed).toMatchObject({ revision: 2, fields: { [fieldId]: 'Door' } });
    expect(sent.at(-1)).toEqual({ url: '/api/v1/view/change', body: { ...known, recordId, version: 'v1', fields: { [fieldId]: 'Door' } } });
    // Read again and nothing looks different: the same number, with the version of now.
    expect((await read()).revision).toBe(2);
    await change('Gate', 2);
    expect(sent.at(-1)?.body).toMatchObject({ version: 'v3' });
    // Somebody who began long ago still says so.
    await change('Wall', 1);
    expect(sent.at(-1)?.body).toMatchObject({ version: 'v1' });
    // Without a number it is about what was seen last.
    await change('Hall');
    expect(sent.at(-1)?.body).toMatchObject({ version: 'v5' });
    expect(onWritten).toHaveBeenCalledTimes(4);
  });
  it('gives another number when somebody else changed what is on the page, but not for a new address of a file', async () => {
    const { now, read } = shared([{ id: 'att', filename: 'plan.pdf', url: '/api/v1/view/files/1?until=1' }]);
    expect((await read()).revision).toBe(1);
    now.value = [{ id: 'att', filename: 'plan.pdf', url: '/api/v1/view/files/1?until=2' }];
    expect((await read()).revision).toBe(1);
    now.value = [];
    expect((await read()).revision).toBe(2);
  });
  it('sends nothing about a record it has never read, and says that it could be another one by now', async () => {
    const { sent, change } = shared();
    await expect(change('Door', 7)).rejects.toMatchObject({ code: 'conflict', path: ['records', 0] });
    expect(sent).toEqual([]);
  });
  it('makes and deletes a record and finds others to link', async () => {
    const { sent, onWritten, params, interfaceId } = shared();
    expect((await call('createRecords', { params, body: { records: [{ fields: { [fieldId]: 'Fence' } }], convertText: true } })).records).toHaveLength(1);
    // Saved, and the page doesn't show it.
    expect(await call('createRecords', { params, body: { records: [{ fields: { [fieldId]: 'gone' } }] } })).toEqual({ records: [], readAt: 2 });
    expect(await call('deleteRecords', { params, body: { ids: [recordId] } })).toEqual({ ids: [recordId] });
    expect(await call('searchPageChoices', { params: { baseId: interfaceId as string as Id<'base'>, interfaceId, pageId }, body: { fieldId, search: 'har', item: 2 }, query: {} })).toEqual({ choices: [], more: false, mayAdd: false });
    expect(sent.map(({ url }) => url.replace('/api/v1/view/', ''))).toEqual(['create', 'create', 'delete', 'choices']);
    expect([sent[0]?.body, sent[2]?.body, sent[3]?.body]).toEqual([{ ...known, fields: { [fieldId]: 'Fence' }, convertText: true }, { ...known, recordId }, { secret: SECRET, pageId, fieldId, search: 'har', item: 2 }]);
    expect(onWritten).toHaveBeenCalledTimes(3);
  });
});
