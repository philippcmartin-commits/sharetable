import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { MoveState } from '@sharetable/shared';

const kept = new Map<string, string>();
const page = { hidden: false, seen: new Set<() => void>() };
vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => { kept.set(key, text); }, removeItem: (key: string) => { kept.delete(key); } });
vi.stubGlobal('document', { get hidden() { return page.hidden; }, addEventListener: (_: string, seen: () => void) => { page.seen.add(seen); }, removeEventListener: (_: string, seen: () => void) => { page.seen.delete(seen); } });

const [said, asked] = [[] as string[], [] as string[]];
let offered: { label: string; run: () => void } | undefined;
const fetched: string[] = [];
const server = new Map<string, MoveState>();
let isDown = false;
/** Answers with a list wait for it, with what they knew when they were asked. */
let slow: Promise<void> | null = null;
const person: { info: { user: { id: string }; viewingAs?: object } | null } = { info: null };
vi.mock('../../src/parts/saveFile.ts', () => ({ download: (address: string) => { fetched.push(address); } }));
vi.mock('../../src/api/call.ts', () => ({ addressOf: (name: string, { moveId }: { moveId: string }) => `${name}/${moveId}`, call: async (name: string, { params }: { params: { workspaceId?: string; moveId?: string } }) => {
  asked.push(name);
  if (isDown) throw new Error('down');
  if (name === 'listMoves') {
    const found = [...server.values()].filter((move) => move.workspaceId === params.workspaceId);
    await slow;
    return { moves: found };
  }
  const move = server.get(params.moveId!)!;
  // One that waits is over at once, one that runs at its next piece.
  if (move.status === 'waiting') server.set(move.id, { ...move, status: 'stopped' });
  return server.get(move.id);
} }));
vi.mock('../../src/parts/Toasts.tsx', () => ({ say: (text: string, { action }: { action?: typeof offered } = {}) => { said.push(text); offered = action; } }));
vi.mock('../../src/state/session.ts', () => ({ signedInAs: () => person.info }));
vi.mock('../../src/state/place.ts', () => ({ basePlace: () => ({}), goTo: () => {} }));

const workspaceId = newId('workspace');
const make = (more: Partial<MoveState> = {}): MoveState => {
  const move: MoveState = { id: newId('move'), kind: 'restore', workspaceId, name: 'Copy', status: 'running', phase: 'records', done: 1, total: 9, problem: null, baseId: null, snapshotId: null, tableId: null, startedAt: new Date().toISOString(), finishedAt: null, ...more };
  server.set(move.id, move);
  return move;
};
const end = (move: MoveState, status: MoveState['status'], more: Partial<MoveState> = {}): void => { server.set(move.id, { ...move, status, phase: null, ...more }); };
type Moves = typeof import('../../src/moving/moves.ts');
let moves: Moves;
let leave = (): void => {};
/** As if the page was loaded again. */
async function load(): Promise<void> { leave(); vi.resetModules(); moves = await import('../../src/moving/moves.ts'); leave = moves.followMoves(); await vi.advanceTimersByTimeAsync(0); }
const keptIds = (): string[] => [...kept.values()].flatMap((text) => (JSON.parse(text) as { id: string }[]).map(({ id }) => id));
beforeEach(async () => {
  vi.useFakeTimers();
  kept.clear(); server.clear(); said.length = 0; asked.length = 0; isDown = false; page.hidden = false;
  person.info = { user: { id: 'usrA' } };
  await load();
});
afterEach(() => { leave(); vi.useRealTimers(); });

describe('work that goes on after the answer', () => {
  it('is told once when it ends, and forgotten if it worked', async () => {
    const move = make();
    moves.follow(move);
    await vi.advanceTimersByTimeAsync(2000);
    expect(said).toEqual([]);
    end(move, 'ready', { baseId: newId('base') });
    await vi.advanceTimersByTimeAsync(5000);
    expect(said).toEqual(['New base "Copy" is ready.']);
    expect(keptIds()).toEqual([]);
    const before = asked.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toHaveLength(before);
  });
  it('keeps a ZIP file until somebody puts it away, and offers it', async () => {
    const move = make({ kind: 'export', baseId: newId('base') });
    moves.follow(move);
    end(move, 'ready');
    await vi.advanceTimersByTimeAsync(5000);
    expect([said.length, offered?.label]).toEqual([1, 'Download']);
    offered?.run();
    expect(fetched).toEqual([`readPackedBase/${move.id}`]);
    moves.show(move.id)();
    expect(keptIds()).toEqual([move.id]);
    moves.putAway(move.id);
    expect(keptIds()).toEqual([]);
  });
  it('is known again after the page was loaded again, only to the same person', async () => {
    const move = make();
    moves.follow(move);
    leave();
    person.info = { user: { id: 'usrB' } };
    end(move, 'failed', { problem: 'broken' });
    await load();
    expect([said, asked]).toEqual([[], []]);
    person.info = { user: { id: 'usrA' } };
    await load();
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('can’t be read');
    // It stays until somebody closes it, but isn't told again.
    await load();
    expect(said).toHaveLength(1);
    expect(keptIds()).toEqual([move.id]);
    moves.putAway(move.id);
    expect(keptIds()).toEqual([]);
  });
  it('is not told while it is on the screen', async () => {
    const move = make();
    moves.follow(move);
    const hide = moves.show(move.id);
    end(move, 'ready');
    await vi.advanceTimersByTimeAsync(5000);
    expect(said).toEqual([]);
    expect(keptIds()).toEqual([move.id]);
    hide();
    expect(keptIds()).toEqual([]);
  });
  it('is not asked for while the window is hidden, and at once when it is seen again', async () => {
    moves.follow(make());
    page.hidden = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([]);
    page.hidden = false;
    for (const seen of page.seen) seen();
    expect(asked).toEqual(['listMoves']);
  });
  it('is asked for ever more rarely', async () => {
    moves.follow(make());
    const during = async (ms: number): Promise<number> => { const before = asked.length; await vi.advanceTimersByTimeAsync(ms); return asked.length - before; };
    const [first, minute, later] = [await during(10_000), await during(50_000), (await during(3_540_000)) / 59];
    expect(first).toBeGreaterThan(8);
    expect(minute).toBeLessThan(30);
    expect(later).toBeLessThan(7);
    // Whoever begins to wait anew is answered quickly again.
    moves.follow(make());
    expect(await during(10_000)).toBeGreaterThan(8);
  });
  it('is asked for again when the server could not be reached', async () => {
    const move = make();
    moves.follow(move);
    isDown = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(keptIds()).toEqual([move.id]);
    isDown = false;
    end(move, 'ready');
    await vi.advanceTimersByTimeAsync(5000);
    expect(said).toHaveLength(1);
  });
  it('is forgotten when the server does not know it any more', async () => {
    const move = make();
    moves.follow(move);
    server.clear();
    await vi.advanceTimersByTimeAsync(2000);
    expect([keptIds(), said]).toEqual([[], []]);
  });
  it('says nothing about a stop to whoever wanted it', async () => {
    const [mine, other] = [make(), make({ name: 'Other' })];
    moves.follow(mine);
    moves.follow(other);
    await moves.stopMove(mine.id);
    end(mine, 'stopped');
    end(other, 'stopped');
    await vi.advanceTimersByTimeAsync(5000);
    expect(said).toEqual(['New base "Other" was stopped. Nothing of the new base was kept.']);
  });
  it('stays over when an older answer comes later', async () => {
    const move = make({ status: 'waiting' });
    moves.follow(move);
    const hide = moves.show(move.id);
    const { promise, resolve } = Promise.withResolvers<void>();
    slow = promise;
    await vi.advanceTimersByTimeAsync(800);
    await moves.stopMove(move.id);
    resolve();
    slow = null;
    await vi.advanceTimersByTimeAsync(0);
    const before = asked.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(asked).toHaveLength(before);
    hide();
    expect([keptIds(), said]).toEqual([[], []]);
  });
  it('is left alone while somebody looks at a base as somebody else', async () => {
    const move = make();
    moves.follow(move);
    person.info = { user: { id: 'usrA' }, viewingAs: {} };
    server.clear();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toEqual([]);
    expect(keptIds()).toEqual([move.id]);
  });
  it('is found when it was started in another browser, but not what is over', async () => {
    const [running, over] = [make(), make({ status: 'failed', problem: 'noSpace' })];
    await moves.findMoves(workspaceId);
    expect(keptIds()).toEqual([running.id]);
    expect(keptIds()).not.toContain(over.id);
  });
  it('begins well with anything in the storage', async () => {
    for (const text of ['{', 'null', '[null,{"id":1},{"id":"mov"}]', '{"id":"mov"}']) { kept.set('moves-usrA', text); await load(); }
    expect(asked).toEqual([]);
  });
});
