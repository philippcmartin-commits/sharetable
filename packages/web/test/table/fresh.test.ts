import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TableData } from '../../src/table/TableData.ts';
import { FakeServer } from './fakeServer.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
let server: FakeServer;
let data: TableData;
const settle = async (ms = 5000) => { await vi.advanceTimersByTimeAsync(ms); };
/** What each opening of the list asked to keep. */
const kept = () => server.asked.filter(({ body }) => body?.size !== undefined && body.list === undefined).map(({ body }) => body.keep?.[0] ?? null);
beforeEach(async () => { vi.useFakeTimers(); server = new FakeServer(10); data = new TableData('appA', 'tblA'); data.show({ search: 'x' }, new Set()); await settle(); });
afterEach(() => { data.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('a new record stays in every list until the person leaves it, and is gone from the next', async () => {
  data.fresh.made('rec3', 'chosen');
  // Still at the record from before: the way takes a moment.
  data.fresh.at('rec1', 'chosen');
  await data.reopen('rec3');
  data.fresh.at('rec3', 'chosen');
  data.refresh();
  await settle();
  // Opened in detail and closed again, while its cell is still chosen.
  data.follow('rec3'); data.follow(null);
  await settle();
  expect(kept()).toEqual([null, 'rec3', 'rec3']);
  data.fresh.at('rec4', 'chosen');
  await settle();
  expect(kept()).toEqual([null, 'rec3', 'rec3', null]);
});
it('on a board it is left when it is closed', async () => {
  data.fresh.made('rec3', 'open');
  await data.reopen('rec3');
  data.follow('rec3');
  data.fresh.at(null, 'chosen');
  await settle();
  expect(kept()).toEqual([null, 'rec3']);
  data.follow(null);
  await settle();
  expect(kept()).toEqual([null, 'rec3', null]);
});
it('another filter or search counts at once', async () => {
  data.fresh.made('rec3', 'open');
  await data.reopen('rec3');
  data.show({ search: 'y' }, new Set());
  await settle();
  expect(kept()).toEqual([null, 'rec3', null]);
});
