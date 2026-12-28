import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_CLOSE, LIVE_LIMITS, newId } from '@sharetable/shared';
import type { LiveRequest } from '@sharetable/shared';
import { behindPage } from '../../src/api/door.ts';

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: LiveRequest[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onopen: (() => void) | null = null;
  isClosed = false;
  onclose: ((event: { code: number }) => void) | null = null;
  constructor() { FakeSocket.all.push(this); }
  send(text: string): void { this.sent.push(JSON.parse(text)); }
  close(): void { this.isClosed = true; this.onclose?.({ code: 1000 }); }
  hear(message: object): void { this.onmessage?.({ data: JSON.stringify({ readAt: 1, ...message }) }); }
}
const [baseId, tableId, other] = [newId('base'), newId('table'), newId('table')];
const flush = () => new Promise<void>((resolve) => { queueMicrotask(resolve); });
let live: typeof import('../../src/state/live.ts')['live'];
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.resetModules();
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:1', pathname: '/', hash: '' });
  ({ live } = await import('../../src/state/live.ts'));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const socket = (index = FakeSocket.all.length - 1): FakeSocket => FakeSocket.all[index] as FakeSocket;

describe('the live connection', () => {
  it('that is still being set up is closed when it stands, and nothing comes from it', () => {
    live.open(baseId);
    const first = socket();
    first.readyState = FakeSocket.CONNECTING;
    const heard = vi.fn();
    live.listen(heard);
    live.close();
    expect(first.isClosed).toBe(false);
    first.onopen?.();
    first.hear({ type: 'ready' });
    expect([first.isClosed, heard.mock.calls.length, FakeSocket.all.length]).toEqual([true, 0, 1]);
  });
  it('sends one request at a time and joins what is wished for in between', async () => {
    live.open(baseId);
    socket().hear({ type: 'ready' });
    expect(socket().sent).toEqual([{ type: 'watch', baseId, tables: [] }]);
    const [first, second] = [vi.fn(), vi.fn()];
    void live.watch(Symbol('a'), { baseId, tableId, records: new Set(['rec1']) }).then(first);
    void live.watch(Symbol('b'), { baseId, tableId, records: new Set(['rec2', 'rec1']) }).then(second);
    await flush();
    expect(socket().sent).toHaveLength(1);
    socket().hear({ type: 'watching', baseId, tables: [] });
    await flush();
    expect(first).not.toHaveBeenCalled();
    expect(socket().sent[1]).toEqual({ type: 'watch', baseId, tables: [{ tableId, records: ['rec1', 'rec2'] }] });
    socket().hear({ type: 'watching', baseId, tables: [tableId] });
    await flush();
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 1]);
  });
  it('follows a table through each of its doors for itself, and only those of the open base', async () => {
    const [interfaceId, pageId] = [newId('interface'), newId('page')];
    const behind = (item: number, base = baseId) => behindPage({ baseId: base, interfaceId, pageId, item, isDraft: false });
    live.open(baseId);
    void live.watch(Symbol('base'), { baseId, tableId, records: new Set(['rec1']) });
    void live.watch(Symbol('a'), { baseId: behind(0), tableId, records: new Set(['rec1']) });
    void live.watch(Symbol('b'), { baseId: behind(1), tableId, records: new Set(['rec2']) });
    void live.watch(Symbol('c'), { baseId: behind(1), tableId, records: new Set(['rec3']) });
    void live.watch(Symbol('d'), { baseId: behind(1, newId('base')), tableId, records: new Set(['rec4']) });
    socket().hear({ type: 'ready' });
    expect(socket().sent[0]?.tables).toEqual([
      { tableId, records: ['rec1'] }, { tableId, door: { page: pageId, item: 0 }, records: ['rec1'] }, { tableId, door: { page: pageId, item: 1 }, records: ['rec2', 'rec3'] },
    ]);
  });
  it('never names more than the server takes, and forgets what nobody follows any more', async () => {
    const key = Symbol('a');
    live.open(baseId);
    void live.watch(key, { baseId, tableId, records: new Set(Array.from({ length: LIVE_LIMITS.records + 5 }, () => newId('record'))) });
    void live.watch(Symbol('b'), { baseId, tableId: other, records: new Set([newId('record')]) });
    socket().hear({ type: 'ready' });
    expect(socket().sent[0]?.tables.map((table) => table.records.length)).toEqual([LIVE_LIMITS.records, 0]);
    void live.watch(key, null);
    socket().hear({ type: 'watching', baseId, tables: [] });
    expect(socket().sent[1]?.tables.map((table) => table.tableId)).toEqual([other]);
  });
  it('comes back by itself, watches again and says that something can have been missed', async () => {
    const heard: string[] = [];
    live.open(baseId);
    live.listen(({ type }) => { heard.push(type); });
    socket().hear({ type: 'ready' });
    const lost = vi.fn();
    void live.watch(Symbol('a'), { baseId, tableId, records: new Set() }).then(lost);
    socket().onclose?.({ code: 1006 });
    await flush();
    expect(lost).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeSocket.all).toHaveLength(2);
    socket().hear({ type: 'ready' });
    expect(socket().sent[0]?.tables).toEqual([{ tableId, records: [] }]);
    socket().hear({ type: 'watching', baseId, tables: [tableId] });
    await flush();
    expect(heard.filter((type) => type === 'again')).toHaveLength(1);
  });
  it('stays away after it was closed', async () => {
    live.open(baseId);
    socket().hear({ type: 'ready' });
    live.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
  it('stays connected without a base, and asks for nothing then', () => {
    live.stay(); live.stay();
    expect(FakeSocket.all).toHaveLength(1);
    socket().hear({ type: 'ready' });
    expect(socket().sent).toEqual([]);
    socket().onclose?.({ code: 1006 });
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(2);
    socket().hear({ type: 'ready' });
    live.open(baseId);
    live.close();
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(2);
  });
  it('makes the first request wait for the first connection, so that nothing falls between the two', async () => {
    live.open(baseId);
    const [first, heard] = [vi.fn(), vi.fn()];
    live.listen(({ type }) => { if (type === 'again') heard(); });
    void live.watch(Symbol('a'), { baseId, tableId, records: new Set() }).then(first);
    socket().hear({ type: 'ready' });
    await flush();
    expect(first).not.toHaveBeenCalled();
    socket().hear({ type: 'watching', baseId, tables: [tableId] });
    await flush();
    await vi.advanceTimersByTimeAsync(5000);
    expect([first.mock.calls.length, heard.mock.calls.length]).toEqual([1, 0]);
  });
  it('lets nobody wait for long, and says it when something can have been missed because of that', async () => {
    live.open(baseId);
    const [first, heard] = [vi.fn(), vi.fn()];
    live.listen(({ type }) => { if (type === 'again') heard(); });
    void live.watch(Symbol('a'), { baseId, tableId, records: new Set() }).then(first);
    await vi.advanceTimersByTimeAsync(600);
    expect(first).toHaveBeenCalledOnce();
    socket().hear({ type: 'ready' });
    socket().hear({ type: 'watching', baseId, tables: [tableId] });
    await flush();
    expect(heard).toHaveBeenCalledOnce();
  });
  it('comes back when the session had ended and is there again by the time it asks', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ user: { id: 'usrA' }, csrfToken: 'x', viewingAs: null }));
    const { session } = await import('../../src/state/session.ts');
    session.set({ state: 'signedIn', info: { user: { id: 'usrA' }, viewingAs: null } as never });
    live.open(baseId);
    socket().hear({ type: 'ready' });
    socket().onclose?.({ code: LIVE_CLOSE.sessionEnded });
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(500); expect(FakeSocket.all).toHaveLength(2); });
    expect(session.get().state).toBe('signedIn');
  });
  it('is silent while the session is over, and afterwards follows the same things again', async () => {
    const { session } = await import('../../src/state/session.ts');
    const info = { user: { id: 'usrA' } } as never;
    const heard: string[] = [];
    session.set({ state: 'signedIn', info });
    live.open(baseId);
    void live.watch(Symbol('a'), { baseId, tableId, records: new Set() });
    socket().hear({ type: 'ready' });
    live.listen(({ type }) => { heard.push(type); });
    session.set({ state: 'ended', info });
    socket(0).hear({ type: 'structure', baseId });
    void live.watch(Symbol('b'), { baseId, tableId: other, records: new Set() });
    await vi.advanceTimersByTimeAsync(60_000);
    expect([FakeSocket.all.length, heard]).toEqual([1, []]);
    session.set({ state: 'signedIn', info });
    expect([FakeSocket.all.length, heard]).toEqual([2, ['again']]);
    socket().hear({ type: 'ready' });
    expect(socket().sent[0]?.tables.map((table) => table.tableId)).toEqual([tableId, other]);
  });
});
