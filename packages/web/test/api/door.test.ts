import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import { call } from '../../src/api/call.ts';
import { behindPage, doorFor, doorIn, isBehindPage, isMeantFor, realBase } from '../../src/api/door.ts';

const [baseId, interfaceId, pageId, tableId, recordId] = [newId('base'), newId('interface'), newId('page'), newId('table'), newId('record')];
const place = { baseId, interfaceId, pageId, item: null, isDraft: false };
afterEach(() => { vi.unstubAllGlobals(); });

describe('a page as the way to its records', () => {
  it.each([place, { ...place, item: 0 }, { ...place, item: 12, isDraft: true }])('is written in place of the base, and read back: %j', (one) => {
    expect(doorIn(behindPage(one))).toEqual(one);
    expect([isBehindPage(behindPage(one)), realBase(behindPage(one))]).toEqual([true, baseId]);
  });
  it('leaves a base as it is', () => { expect([doorIn(baseId), doorFor(baseId), isBehindPage(baseId), realBase(baseId)]).toEqual([null, undefined, false, baseId]); });
  it('goes along with every request, whoever makes it', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(url); return Response.json({}); });
    const table = { baseId: behindPage({ ...place, item: 0, isDraft: true }), tableId };
    await call('listRecords', { params: table, body: {} });
    await call('recordHistory', { params: { ...table, recordId }, query: { before: 'x' } });
    // The server refuses the page here. Without it, somebody with the base would get more than the page shows.
    await call('restore', { params: { baseId: behindPage(place) }, body: { ids: [recordId] } });
    const path = `/api/v1/bases/${baseId}`;
    expect(asked).toEqual([
      `${path}/tables/${tableId}/records/list?page=${pageId}&item=0&draft=1`, `${path}/tables/${tableId}/records/${recordId}/history?before=x&page=${pageId}&item=0&draft=1`,
      `${path}/trash/restore?page=${pageId}`,
    ]);
  });
  it('hears only what is said about its own door', () => {
    const mine = behindPage({ ...place, item: 2 });
    expect(isMeantFor(mine, { page: pageId, item: 2 })).toBe(true);
    expect([undefined, { page: pageId }, { page: pageId, item: 3 }, { page: newId('page'), item: 2 }, { page: pageId, item: 2, draft: '1' as const }].map((door) => isMeantFor(mine, door))).toEqual([false, false, false, false, false]);
    expect([isMeantFor(baseId, undefined), isMeantFor(baseId, { page: pageId })]).toEqual([true, false]);
  });
});
