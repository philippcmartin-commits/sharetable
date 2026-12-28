import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { LiveDoor } from '@sharetable/shared';
import { behindPage } from '../../src/api/door.ts';
import { doomed } from '../../src/table/askDelete.ts';
import { Changes } from '../../src/table/Changes.ts';
import { changesOf, forgetChanges } from '../../src/table/openChanges.ts';
import { TableData } from '../../src/table/TableData.ts';
import { FakeServer } from './fakeServer.ts';

const heard = new Set<(message: object) => void>();
vi.mock('../../src/state/live.ts', () => ({ live: { listen: (listener: (message: object) => void) => { heard.add(listener); return () => heard.delete(listener); }, watch: () => Promise.resolve() } }));
const [baseId, interfaceId, pageId] = [newId('base'), newId('interface'), newId('page')];
const list = (item: number) => behindPage({ baseId, interfaceId, pageId, item, isDraft: false });
const tableId = 'tblA';
let server: FakeServer;
let data: TableData;
beforeEach(async () => {
  server = new FakeServer(20);
  data = new TableData(list(0), tableId);
  data.show({}, new Set());
  await vi.waitFor(() => { expect(data.at(19)).toBeTruthy(); });
});
afterEach(() => { data.close(); forgetChanges(); vi.unstubAllGlobals(); });

describe('records behind a page of an interface', () => {
  it('two lists of one table on a dashboard hear each only what is meant for them', async () => {
    const other = new TableData(list(1), tableId);
    other.show({}, new Set());
    await vi.waitFor(() => { expect(other.at(3)).toBeTruthy(); });
    const say = (fldName: string, door?: LiveDoor) => { for (const listener of [...heard]) listener({ type: 'records', tableId, readAt: 900, gone: [], changed: [{ id: 'rec3', number: 3, revision: 2, createdAt: '', fields: { fldName } }], ...(door ? { door } : {}) }); };
    const names = () => [data, other].map((one) => one.at(3)?.fields['fldName']);
    say('Through the base');
    say('Through another page', { page: newId('page'), item: 0 });
    expect(names()).toEqual(['Name 3', 'Name 3']);
    say('Through the first list', { page: pageId, item: 0 });
    expect(names()).toEqual(['Through the first list', 'Name 3']);
    other.close();
  });
  it('have their own list of what can be undone, for each page and list', () => {
    const [first, again, second, base] = [list(0), list(0), list(1), baseId].map((one) => changesOf({ baseId: one, tableId }));
    expect(first).toBe(again);
    expect(new Set([first, second, base]).size).toBe(3);
  });
  it('are asked about before they are deleted, and can not be brought back', async () => {
    const changes = new Changes({ baseId: list(0), tableId });
    const ids = () => server.asked.filter(({ path }) => path.includes('/delete')).map(({ body }) => body.ids);
    const no = changes.remove(['rec1']);
    expect(doomed.get()?.count).toBe(1);
    doomed.get()?.answer(false);
    expect([await no, ids(), doomed.get()]).toEqual([false, [], null]);
    const yes = changes.remove(['rec1', 'rec2']);
    doomed.get()?.answer(true);
    expect([await yes, ids(), changes.state.get().undo]).toEqual([true, [['rec1', 'rec2']], []]);
    // Taking back a new record deletes it, and that can't be repeated either.
    await changes.create([{}]);
    expect(await changes.undo()).toBe('New record');
    expect(changes.state.get()).toMatchObject({ undo: [], redo: [] });
    expect(server.asked.filter(({ path }) => path.includes('restore') || !path.includes(`page=${pageId}&item=0`))).toEqual([]);
  });
});
