import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { call } from '../../src/api/call.ts';
import { behindPage, isBehindPage } from '../../src/api/door.ts';
import { enterByLink, isByLink, leaveLink } from '../../src/api/linkDoor.ts';

const [pageId, tableId, recordId] = [newId('page'), newId('table'), newId('record')];
const SECRET = 'a-secret-that-is-long-enough';
interface Sent { url: string; body: unknown }
function server(answer: (sent: Sent) => Response = () => Response.json({ name: 'Projects' })): Sent[] {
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
      () => call('updateRecords', { params, body: { records: [] } }), () => call('readBase', { params })]) await expect(ask()).rejects.toMatchObject({ code: 'notAllowed' });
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
