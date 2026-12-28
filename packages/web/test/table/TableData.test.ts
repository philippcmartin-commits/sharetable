import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LiveMessage } from '@sharetable/shared';
import { TableData } from '../../src/table/TableData.ts';
import { FakeServer } from './fakeServer.ts';

const heard: ((message: object) => void)[] = [];
const watched: (object | null)[] = [];
vi.mock('../../src/state/live.ts', () => ({ live: { listen: (listener: (message: object) => void) => { heard.push(listener); return () => { heard.length = 0; }; }, watch: (_: symbol, wish: object | null) => { watched.push(wish); return Promise.resolve(); } } }));
const say = (message: Partial<LiveMessage> & { type: string }) => { for (const listener of [...heard]) listener({ tableId: 'tblA', changed: [], gone: [], ...message }); };

let server: FakeServer;
let data: TableData;
const settle = async (ms = 0) => { await vi.advanceTimersByTimeAsync(ms); };
const nameAt = (place: number) => data.at(place)?.fields['fldName'];
beforeEach(async () => {
  vi.useFakeTimers();
  heard.length = 0;
  server = new FakeServer(1000);
  data = new TableData('appA', 'tblA');
  data.want(0, 30);
  data.show({}, new Set(['fldSort']));
  await settle();
});
afterEach(() => { data.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const opens = () => server.asked.filter(({ body }) => body?.size !== undefined && body.list === undefined).length;

describe('the records of an open table', () => {
  it('loads what is on the screen and a little more, and any other place when asked', async () => {
    expect([data.state.get().head?.count, nameAt(0), nameAt(89), data.at(500)]).toEqual([1000, 'Name 0', 'Name 89', undefined]);
    data.want(700, 730);
    await settle();
    expect([nameAt(640), nameAt(789), data.at(500), opens()]).toEqual(['Name 640', 'Name 789', undefined, 1]);
  });
  it('fetches a stretch that is longer than one answer', async () => {
    expect((await data.fetch(Array.from({ length: 450 }, (_, index) => 300 + index))).map((record) => record?.fields['fldSort'])).toEqual(Array.from({ length: 450 }, (_, index) => 300 + index));
  });
  it('shows changes of others in place, and opens the list again only if a deciding field changed', async () => {
    say({ type: 'records', readAt: 999, changed: [{ id: 'rec3', number: 3, revision: 2, createdAt: '', fields: { fldName: 'Other', fldSort: 3 } }] });
    await settle(5000);
    expect([nameAt(3), opens()]).toEqual(['Other', 1]);
    server.find('rec3')!.fields['fldSort'] = 900.5;
    say({ type: 'records', readAt: 1000, changed: [structuredClone(server.find('rec3')!)] });
    expect(data.state.get().isStale).toBe(true);
    await settle(5000);
    expect([opens(), nameAt(3), data.state.get().isStale]).toEqual([2, 'Name 4', false]);
  });
  it('an older answer never overwrites a newer message', async () => {
    server.isSlow = true;
    data.want(150, 180);
    await settle();
    say({ type: 'records', readAt: 5000, changed: [{ id: 'rec5', number: 5, revision: 9, createdAt: '', fields: { fldName: 'Newer', fldSort: 5 } }] });
    data.take([{ id: 'rec5', number: 5, revision: 2, createdAt: '', fields: { fldName: 'Older', fldSort: 5 } }], 4000);
    server.isSlow = false; server.go();
    await settle();
    expect(nameAt(5)).toBe('Newer');
  });
  it('the number of comments follows messages, and an older answer changes nothing', async () => {
    const comments = () => data.at(3)?.comments;
    expect(comments()).toBe(0);
    say({ type: 'comments', recordId: 'rec3', count: 2, readAt: 5000 } as never);
    expect(comments()).toBe(2);
    say({ type: 'comments', recordId: 'rec3', count: 1, readAt: 4000 } as never);
    // A change of the record says nothing about its comments.
    say({ type: 'records', readAt: 6000, changed: [{ id: 'rec3', number: 3, revision: 2, createdAt: '', fields: { fldName: 'Other', fldSort: 3 } }] });
    expect([comments(), nameAt(3)]).toEqual([2, 'Other']);
    data.refresh();
    await settle(5000);
    expect([opens(), comments()]).toEqual([2, 2]);
  });
  it('waits while someone edits, and at least two seconds between two lists', async () => {
    const release = data.hold();
    data.refresh();
    await settle(10_000);
    expect(opens()).toBe(1);
    release(); release();
    await settle(60);
    expect(opens()).toBe(2);
    data.refresh();
    await settle(1500);
    expect(opens()).toBe(2);
    await settle(600);
    expect(opens()).toBe(3);
  });
  it('keeps the first record on the screen when the order has changed', async () => {
    data.want(500, 530);
    await settle();
    for (let index = 0; index < 10; index += 1) server.records.push({ id: `extra${index}`, number: 1, revision: 1, createdAt: '', fields: { fldSort: -1 } });
    data.refresh();
    await settle(3000);
    expect(data.placeOf('rec500')).toBe(510);
  });
  it('leaves an empty place for a record that is gone, until the list is new', async () => {
    say({ type: 'records', readAt: 999, gone: ['rec2'] });
    expect([data.at(2), nameAt(3)]).toEqual([null, 'Name 3']);
    server.records = server.records.filter(({ id }) => id !== 'rec2');
    await settle(3000);
    expect(nameAt(2)).toBe('Name 3');
  });
  it('opens the list again when the server has forgotten it', async () => {
    let first = true;
    server.refuse = (_, body) => { if (!body.list || !first) return null; first = false; return { code: 'invalidRequest', path: ['list'] }; };
    data.want(700, 730);
    await settle();
    expect([opens(), nameAt(700), data.state.get().error]).toEqual([2, 'Name 700', null]);
  });
  it('opens the list again after an own change that moves a record, although the screen showed the new value already', async () => {
    data.pretend('rec3', { fldSort: 900.5 });
    expect([data.at(3)?.fields['fldSort'], data.state.get().isStale]).toEqual([900.5, false]);
    server.find('rec3')!.fields['fldSort'] = 900.5;
    data.take([structuredClone(server.find('rec3')!)], 999);
    expect(data.state.get().isStale).toBe(true);
    await settle(3000);
    expect([opens(), nameAt(3)]).toEqual([2, 'Name 4']);
  });
  it('drops an answer that is on its way when a cell begins to be edited, and fetches the list again afterwards', async () => {
    server.records.unshift({ id: 'first', number: 0, revision: 1, createdAt: '', fields: { fldName: 'First', fldSort: -1 } });
    server.isSlow = true;
    data.refresh();
    await settle(3000);
    expect(data.state.get().isOpening).toBe(true);
    const release = data.hold({ still: true });
    server.isSlow = false; server.go();
    await settle();
    expect([nameAt(0), data.state.get()]).toMatchObject(['Name 0', { isOpening: false, isStale: true }]);
    // The server still has the list on the screen, so other places of it can be loaded.
    data.want(700, 730);
    await settle();
    expect([nameAt(700), opens()]).toEqual(['Name 700', 2]);
    data.show({ search: 'x' }, new Set());
    await settle(3000);
    expect(opens()).toBe(2);
    release();
    await settle(100);
    expect([data.placeOf('rec700'), opens()]).toEqual([701, 3]);
    // Every list but the one before is given back.
    expect(server.lists.size).toBe(2);
  });
  it('other settings of the view don\'t wait for a record that is only kept in its place', async () => {
    const release = data.hold();
    data.show({ search: 'x' }, new Set());
    await settle();
    expect(opens()).toBe(2);
    release();
  });
  it('says that the records are from before when the new list can\'t be fetched, and still loads places of the old one', async () => {
    server.refuse = (_, body) => (body.search ? { code: 'busy' } : null);
    data.show({ search: 'Name 7' }, new Set());
    await settle(10_000);
    expect([data.state.get(), opens()]).toMatchObject([{ isOutdated: true, isStale: true, error: { code: 'busy' } }, 2]);
    data.want(700, 730);
    await settle();
    expect([nameAt(700), data.state.get().isOutdated, data.state.get().error]).toMatchObject(['Name 700', true, { code: 'busy' }]);
    server.refuse = () => null;
    await data.reopen();
    expect(data.state.get()).toMatchObject({ isOutdated: false, isStale: false, error: null });
  });
  it('counts when other records are chosen, but not when they are only sorted or fetched again', async () => {
    const seen = [data.state.get().selects];
    const wait = async () => { await settle(3000); seen.push(data.state.get().selects); };
    data.refresh(); await wait();
    data.show({ sort: [{ fieldId: 'fldSort', direction: 'asc' }] } as never, new Set()); await wait();
    data.show({ search: 'x' }, new Set()); seen.push(data.state.get().selects); await wait();
    expect(seen.map((count) => count - seen[0]!)).toEqual([0, 0, 0, 1, 2]);
  });
  it('a record that is gone does not come back with an older answer', async () => {
    data.follow('rec3');
    await settle();
    expect(data.state.get().followed?.record).toMatchObject({ id: 'rec3' });
    say({ type: 'records', readAt: 5000, gone: ['rec3'] });
    const old = structuredClone(server.find('rec3')!);
    data.take([old], 4000);
    expect([data.at(3), data.record('rec3'), data.state.get().followed?.record]).toEqual([null, undefined, null]);
    data.take([{ ...old, revision: 5 }], 6000);
    expect(data.state.get().followed?.record).toMatchObject({ revision: 5 });
  });
  it('loads several stretches, and shows a new list only when all of them are there', async () => {
    const whole: boolean[] = [];
    // Two lists side by side: one from the start, one from the middle.
    data.wantEach(({ count }) => [[0, 10], [count / 2, count / 2 + 150]], 5);
    await settle();
    expect([nameAt(495), nameAt(654), data.at(494), data.at(655)]).toEqual(['Name 495', 'Name 654', undefined, undefined]);
    server.records = server.records.filter(({ number }) => number >= 100);
    const stop = data.state.subscribe(() => { if (data.state.get().head?.count === 900) whole.push(data.at(0) !== undefined && data.at(450) !== undefined && data.at(599) !== undefined); });
    data.refresh();
    await settle(3000);
    stop();
    expect([whole[0], nameAt(0), nameAt(450)]).toEqual([true, 'Name 100', 'Name 550']);
  });
  it('follows nothing any more once it is closed, also when an answer comes late', async () => {
    server.isSlow = true;
    data.want(700, 730);
    await settle();
    data.close();
    expect(watched.at(-1)).toBeNull();
    server.go();
    await settle(1000);
    expect(watched.at(-1)).toBeNull();
    server.isSlow = false;
  });
  it('waits for the part it is to show, and asks for it together with the own filter', async () => {
    data.close();
    server = new FakeServer(50);
    data = new TableData('appA', 'tblA');
    data.narrow('later');
    data.show({ filter: { match: 'any', items: [{ field: 'fldName', operator: 'isNotEmpty' }] } }, new Set());
    await settle();
    expect(opens()).toBe(0);
    const part = { match: 'all' as const, items: [{ field: 'fldSort', operator: 'lt' as const, value: 40 }] };
    data.narrow({ filter: part, fits: ({ fields }) => Number(fields['fldSort']) < 40 });
    await settle();
    expect(server.asked[0]?.body.filter).toEqual({ match: 'all', items: [{ match: 'any', items: [{ field: 'fldName', operator: 'isNotEmpty' }] }, { field: 'fldSort', operator: 'lt', value: 40 }] });
    const other = (id: string, fldSort: number) => ({ type: 'records' as const, readAt: 999, changed: [{ id, number: 1, revision: 2, createdAt: '', fields: { fldSort } }] });
    say(other('recFar', 41));
    expect(data.state.get().isStale).toBe(false);
    say(other('recNear', 39));
    expect(data.state.get().isStale).toBe(true);
  });
  it('drops places far away in a long list', async () => {
    data.close();
    server = new FakeServer(20_000);
    data = new TableData('appA', 'tblA');
    data.show({}, new Set());
    await settle();
    for (let place = 0; place < 9000; place += 100) { data.want(place, place + 30); await settle(); }
    expect([data.at(0), nameAt(8900)]).toEqual([undefined, 'Name 8900']);
    data.want(0, 30);
    await settle();
    expect(nameAt(0)).toBe('Name 0');
  });
  it('keeps showing an own value on its way while others change the record, in the list and in the open record', async () => {
    data.follow('rec3');
    await settle();
    const release = data.pretend('rec3', { fldName: 'Typed' });
    const shown = () => [data.at(3)?.fields, data.state.get().followed?.record?.fields, data.confirmed('rec3')?.fields['fldName']];
    say({ type: 'records', readAt: 999, changed: [{ id: 'rec3', number: 3, revision: 2, createdAt: '', fields: { fldName: 'Name 3', fldSort: 3.5 } }] });
    expect(shown()).toEqual([{ fldName: 'Typed', fldSort: 3.5 }, { fldName: 'Typed', fldSort: 3.5 }, 'Name 3']);
    release(); release();
    expect(shown()).toEqual([{ fldName: 'Name 3', fldSort: 3.5 }, { fldName: 'Name 3', fldSort: 3.5 }, 'Name 3']);
  });
  it('follows one record with all its fields, also when the list does not have it', async () => {
    const followed = () => data.state.get().followed;
    data.follow('rec900');
    expect(followed()?.record).toBe(undefined);
    await settle();
    expect([followed()?.record?.fields['fldName'], data.record('rec900')?.id]).toEqual(['Name 900', 'rec900']);
    const release = data.pretend('rec900', { fldName: 'Typed' });
    expect(followed()?.record?.fields).toEqual({ fldName: 'Typed', fldSort: 900 });
    release();
    expect(followed()?.record?.fields).toEqual({ fldName: 'Name 900', fldSort: 900 });
    say({ type: 'records', readAt: 999, changed: [{ id: 'rec900', number: 1, revision: 3, createdAt: '', fields: { fldName: 'Theirs' } }] });
    expect(followed()?.record?.fields['fldName']).toBe('Theirs');
    // An answer from before that message.
    data.take([{ id: 'rec900', number: 1, revision: 2, createdAt: '', fields: { fldName: 'Late' } }], 500);
    expect(followed()?.record?.fields['fldName']).toBe('Theirs');
    say({ type: 'records', readAt: 1000, gone: ['rec900'] });
    expect(followed()?.record).toBe(null);
    data.follow(null);
    expect([followed(), data.record('rec900')]).toEqual([null, undefined]);
  });
  it('fetches the followed record again when rights or fields have changed', async () => {
    data.follow('rec1');
    await settle();
    server.find('rec1')!.fields['fldName'] = 'Fresh';
    server.readAt = 2000;
    say({ type: 'structure', readAt: 1500 });
    await settle();
    expect(data.state.get().followed?.record?.fields['fldName']).toBe('Fresh');
  });
});
