import type { ReadAttachment } from '@sharetable/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasPreview } from '../../src/extensions/frame/files/draw.ts';
import { DrawingLine } from '../../src/extensions/frame/files/line.ts';
import { heldInBase } from '../../src/extensions/frame/held.ts';
import { forgetChanges } from '../../src/table/openChanges.ts';
import { base, FakeBase, rec, when } from './fakeBase.ts';
import { madeUp, place, start } from './openPlace.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
const drawing = vi.hoisted(() => ({ files: [] as string[] }));
// Drawing needs a browser: `tools/browser/flows/clientDashboard.ts` tries that.
vi.mock('../../src/extensions/frame/files/draw.ts', async (load) => ({ ...await load<object>(), drawFile: async ({ url }: ReadAttachment) => { drawing.files.push(url); return 'drawn'; } }));

let server: FakeBase;
const settle = async (ms = 100): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
beforeEach(() => { vi.useFakeTimers(); server = madeUp(); drawing.files = []; });
afterEach(() => { forgetChanges(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const plan: ReadAttachment = { id: 'attPlan', filename: 'plan.png', type: 'image/png', size: 1000, url: '/plan' };
const at = (record: string, fieldId = 'fldTitle', file = plan) => ({ record: rec(record), fieldId, file, all: [file] });
const said = async (work: Promise<unknown>): Promise<unknown> => { const answer = work.catch((error: Error) => error.message); await settle(); return answer; };

describe('a file for an extension in a base', () => {
  it('is drawn for a record that the place shows', async () => {
    const { wiring } = start(place());
    expect(await said(wiring.picture('tasks', at('open1')))).toBe('drawn');
    expect(drawing.files).toEqual(['/plan']);
  });
  it('is refused for a record that has just left the conditions, even if the extension still has it', async () => {
    const { wiring, opened } = start(place());
    Object.assign(server.find('open1')!.fields, { fldState: 'shut' });
    for (const record of ['open1', 'shut1', 'nobody']) expect(await said(wiring.picture('tasks', at(record)))).toMatch(/no such record/);
    wiring.openFile('tasks', at('open1'));
    await settle();
    expect([drawing.files, opened]).toEqual([[], []]);
  });
  it('is refused for a field or table that the place no longer has', async () => {
    const { wiring, now, opened } = start(place());
    expect(await said(wiring.picture('tasks', at('open1', 'fldSecret')))).toMatch(/no such file/);
    expect(await said(wiring.picture('people', at('open1')))).toMatch(/no such table/);
    now.held = heldInBase(base(), place({}, [{ fieldId: 'fldWho' }, { fieldId: 'fldState', shown: false }]));
    expect(await said(wiring.picture('tasks', at('open1')))).toMatch(/no such file/);
    now.held = heldInBase(base([]), place());
    expect(await said(wiring.picture('tasks', at('open1')))).toMatch(/no such table/);
    wiring.openFile('tasks', at('open1'));
    await settle();
    expect([drawing.files, opened]).toEqual([[], []]);
  });
  it('is not fetched if the right went away while the record was looked up', async () => {
    const { wiring, now } = start(place());
    server.refuse = () => { now.held = {}; return null; };
    expect(await said(wiring.picture('tasks', at('open1')))).toMatch(/no such table/);
    expect(drawing.files).toEqual([]);
  });
  it('opens in the app with the others of its cell', async () => {
    const { wiring, opened } = start(place({ filter: when(['fldState', 'is', 'open']) }));
    wiring.openFile('tasks', at('open2'));
    await settle();
    expect(opened).toEqual([['file', { files: [plan], id: 'attPlan' }]]);
  });
  it('without a preview is not even asked for', async () => {
    const { wiring } = start(place());
    for (const type of ['image/svg+xml', 'text/html', 'application/zip', 'application/octet-stream', 'application/xhtml+xml', 'text/xml']) {
      expect(hasPreview({ type, size: 10 }), type).toBe(false);
      expect(await said(wiring.picture('tasks', at('open1', 'fldTitle', { ...plan, type })))).toBeNull();
    }
    for (const [type, size] of [['image/png', 25_000_001], ['application/pdf', 25_000_001], ['text/plain', 1_000_001]] as const) expect(hasPreview({ type, size }), type).toBe(false);
    expect([server.asked, drawing.files]).toEqual([[], []]);
  });
  it('is left alone once the extension is gone', async () => {
    const { wiring } = start(place());
    server.wait = () => 1000;
    const over: string[] = [];
    for (let time = 0; time < 5; time += 1) wiring.picture('tasks', at('open1')).catch((error: Error) => { over.push(error.message); });
    await settle(10);
    wiring.close();
    await settle(5000);
    // Those that had begun were given up, the others were never asked about.
    expect([over, server.asked.length]).toEqual([['ended', 'ended', 'ended'], 3]);
  });
});

describe('the line of files that are drawn', () => {
  const run = (line: DrawingLine, sizes: readonly number[], ms = 0) => {
    const seen = { begun: 0, atOnce: 0, most: 0 };
    for (const size of sizes) void line.add({ size }, async () => { seen.begun += 1; seen.atOnce += 1; seen.most = Math.max(seen.most, seen.atOnce); await new Promise((done) => { setTimeout(done, ms); }); seen.atOnce -= 1; }).catch(() => {});
    return seen;
  };
  it('draws three at once', async () => {
    const seen = run(new DrawingLine(), Array.from({ length: 10 }, () => 1), 50);
    await settle(1000);
    expect(seen).toEqual({ begun: 10, atOnce: 0, most: 3 });
  });
  it('makes thousands wait, by number and by size, and forgets none', async () => {
    const many = run(new DrawingLine(), Array.from({ length: 150 }, () => 1));
    await settle(9000);
    expect(many.begun).toBe(60);
    await settle(10_000);
    expect(many.begun).toBe(120);
    await settle(10_000);
    expect(many.begun).toBe(150);
    const large = run(new DrawingLine(), Array.from({ length: 8 }, () => 25_000_000));
    await settle(9000);
    expect(large.begun).toBe(3);
    await settle(20_000);
    expect(large.begun).toBe(8);
  });
  it('gives up on one that never ends, and goes on with the next', async () => {
    const line = new DrawingLine();
    const never = Array.from({ length: 3 }, () => line.add({ size: 1 }, () => new Promise(() => {})).catch((error: Error) => error.message));
    const next = line.add({ size: 1 }, async () => 'next');
    await settle(31_000);
    expect([await Promise.all(never), await next]).toEqual([['ended', 'ended', 'ended'], 'next']);
  });
  it('one that fails keeps nobody else waiting', async () => {
    const line = new DrawingLine();
    const all = [...Array.from({ length: 4 }, () => line.add({ size: 1 }, async () => { throw new Error('broken'); }).catch((error: Error) => error.message)), line.add({ size: 1 }, async () => 'fine')];
    await settle();
    expect(await Promise.all(all)).toEqual(['broken', 'broken', 'broken', 'broken', 'fine']);
  });
});
