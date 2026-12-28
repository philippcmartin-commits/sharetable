import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { CsvFile, Id, ImportView, OfferedLink } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import type { DraftMemory } from '../../src/movingIn/files/draftMemory.ts';
import type { DraftServer } from '../../src/movingIn/files/draftServer.ts';
import { ImportDraft } from '../../src/movingIn/files/importDraft.ts';
import { lostText } from '../../src/movingIn/files/DraftTrouble.tsx';
import { sheetsOf } from '../../src/movingIn/files/sheets.ts';
import { csvFile } from './csvFiles.ts';

type ImportId = Id<'import'>;
const workspaceId = newId('workspace');
const error = (code: ApiError['code'], path: string[] = []): ApiError => new ApiError(code, `${code}.`, path, null);
const GONE = error('notFound', ['importId']);

/** Keeps drafts as the server does. `onAdd` decides how an upload goes. */
function fakes() {
  const drafts = new Map<ImportId, CsvFile[]>();
  const known: ImportId[] = [];
  let current: ImportId | null = null;
  let last = 0;
  const does = { onAdd: async (_signal: AbortSignal): Promise<'fine' | 'lost' | 'refused' | 'answered'> => 'fine', most: 9, reads: 0, links: [] as OfferedLink[], /** `each`: as the server does it, every draft begins with 1. */ numbers: 'all' as 'all' | 'each' };
  const lasts = new Map<ImportId, number>();
  const numberIn = (id: ImportId): number => { if (does.numbers === 'all') return last += 1; const next = (lasts.get(id) ?? 0) + 1; lasts.set(id, next); return next; };
  const at = (id: ImportId): CsvFile[] => { const files = drafts.get(id); if (!files) throw GONE; return files; };
  const view = (id: ImportId): ImportView => ({ id, files: [...at(id)], links: does.links, expiresAt: '' });
  const server: DraftServer = {
    begin: async () => { if (drafts.size >= does.most) throw error('busy'); const id = newId('import'); drafts.set(id, []); return view(id); },
    read: async (id) => { does.reads += 1; return view(id); },
    add: async (id, file, { signal }) => {
      const files = at(id);
      const how = await does.onAdd(signal);
      if (how === 'refused') throw error('offline');
      const added = csvFile(numberIn(id), file.name, ['A'], { size: file.size });
      files.push(added);
      if (how === 'lost' || (signal.aborted && how !== 'answered')) throw error('offline');
      return added;
    },
    change: async (id, file, change) => { const files = at(id); const index = files.findIndex((one) => one.file === file); return files[index] = { ...files[index]!, ...change } as CsvFile; },
    remove: async (id, file) => { const files = at(id); const index = files.findIndex((one) => one.file === file); if (index < 0) throw error('notFound', ['fileNumber']); files.splice(index, 1); },
    cancel: async (id) => { drafts.delete(id); },
  };
  const memory: DraftMemory = {
    current: () => current, begin: (id) => { current = id; known.push(id); }, forget: (id) => { if (current === id) current = null; known.splice(known.indexOf(id), known.includes(id) ? 1 : 0); },
    oldest: () => { const id = known.find((one) => one !== current); return id ? { id, workspaceId } : null; },
  };
  return { drafts, known, does, server, memory };
}
const file = (name: string, size = 5): File => new File(['a'.repeat(size)], name);
const settled = async (draft: ImportDraft): Promise<void> => { await vi.waitFor(() => { expect(draft.state.get().uploads.every(({ state }) => state === 'failed')).toBe(true); }); await new Promise((done) => { setTimeout(done, 5); }); };
const tables = (draft: ImportDraft): string[] => draft.state.get().files.map((one) => (one.kind === 'csv' ? one.table : one.name));

let all: ReturnType<typeof fakes>;
let draft: ImportDraft;
const another = (kind: 'csv' | 'zip' = 'csv'): ImportDraft => new ImportDraft({ server: all.server, memory: all.memory, kind });
beforeEach(() => { all = fakes(); draft = another(); });

describe('files that wait on the server', () => {
  it('come one after the other, with the links between them', async () => {
    let atOnce = 0;
    all.does.links = [{ file: 2, column: 0, toFile: 1, values: 1, found: 1 }];
    all.does.onAdd = async () => { atOnce += 1; expect(atOnce).toBe(1); await Promise.resolve(); atOnce -= 1; return 'fine'; };
    draft.add([file('a'), file('b')]);
    await settled(draft);
    expect([tables(draft), draft.state.get().links.length, all.drafts.size]).toEqual([['a', 'b'], 1, 1]);
  });
  it('are 50 at most, and what is over is told', async () => {
    draft.add(Array.from({ length: 52 }, (_, at) => file(`f${at}`)));
    expect(draft.state.get().trouble).toBe('One import takes 50 files. 2 were not taken.');
    await settled(draft);
    expect(tables(draft)).toHaveLength(50);
  });
  // The answer is lost with the stop, or it was here just before.
  it.each(['fine', 'answered'] as const)('are taken back when they are stopped, even if they had arrived already: %s', async (how) => {
    let isOnItsWay = false;
    const removed = vi.spyOn(all.server, 'remove');
    all.does.onAdd = (signal) => new Promise((done) => { isOnItsWay = true; signal.addEventListener('abort', () => { done(how); }); });
    draft.add([file('a')]);
    await vi.waitFor(() => { expect(isOnItsWay).toBe(true); });
    draft.stop(draft.state.get().uploads[0]!.key);
    expect(draft.state.get().uploads).toEqual([]);
    await vi.waitFor(() => { expect(removed).toHaveBeenCalledTimes(1); });
    expect([[...all.drafts.values()], tables(draft)]).toEqual([[[]], []]);
  });
  it('are not sent twice when only the answer was lost', async () => {
    all.does.onAdd = async () => 'lost';
    draft.add([file('a')]);
    await settled(draft);
    expect(draft.state.get().uploads[0]).toMatchObject({ state: 'failed', canRetry: true });
    all.does.onAdd = async () => 'fine';
    draft.retry(draft.state.get().uploads[0]!.key);
    await settled(draft);
    expect([tables(draft), [...all.drafts.values()][0]?.length]).toEqual([['a'], 1]);
  });
  it('are sent again when they never arrived', async () => {
    all.does.onAdd = async () => 'refused';
    draft.add([file('a')]);
    await settled(draft);
    all.does.onAdd = async () => 'fine';
    draft.retry(draft.state.get().uploads[0]!.key);
    await settled(draft);
    expect(tables(draft)).toEqual(['a']);
  });
  it('are there again after the page was loaded again, and gone after the start', async () => {
    draft.add([file('a')]);
    await settled(draft);
    const next = another();
    await next.resume();
    expect(tables(next)).toEqual(['a']);
    next.started();
    expect([all.memory.current(), next.id]).toEqual([null, null]);
  });
  it('can be sent again when the server forgot them', async () => {
    draft.add([file('a'), file('b')]);
    await settled(draft);
    all.drafts.clear();
    await draft.change(1, { hasHeader: false });
    expect([draft.state.get().lost, tables(draft)]).toEqual([{ files: 2, known: 2 }, []]);
    draft.sendAgain();
    await settled(draft);
    expect([draft.state.get().lost, tables(draft)]).toEqual([null, ['a', 'b']]);
  });
  it('never get what was set for another file that had the same number before', async () => {
    all.does.numbers = 'each';
    draft.add([file('old'), file('american'), file('european')]);
    await settled(draft);
    await draft.remove(1);
    draft.edit(() => ({ 2: { width: 1, table: 'American orders', columns: {}, days: { 0: false }, decimals: { 0: '.' }, links: [] } }));
    const names = (): string[] => sheetsOf(draft.state.get().files as CsvFile[], draft.state.get().changes).map(({ file: { filename }, table }) => `${filename} ${table}`);
    expect(names()).toEqual(['american.csv American orders', 'european.csv european']);
    all.drafts.clear();
    await draft.change(2, { hasHeader: false });
    draft.sendAgain();
    await settled(draft);
    expect(draft.state.get().files.map((one) => one.file)).toEqual([1, 2]);
    expect(names()).toEqual(['american.csv american', 'european.csv european']);
  });
  it('are all still known when others were sent before somebody sends them again', async () => {
    all.does.numbers = 'each';
    draft.add([file('a')]);
    await settled(draft);
    all.drafts.clear();
    await draft.change(1, { hasHeader: false });
    draft.add([file('b')]);
    await settled(draft);
    draft.sendAgain();
    await settled(draft);
    expect(tables(draft)).toEqual(['b', 'a']);
    all.drafts.clear();
    await draft.change(1, { hasHeader: false });
    expect(draft.state.get().lost).toEqual({ files: 2, known: 2 });
  });
  it('are lost, and not mixed with others, if only the second look finds the draft gone', async () => {
    draft.add([file('a')]);
    await settled(draft);
    all.drafts.clear();
    await draft.resume();
    expect([tables(draft), draft.id, draft.state.get().lost]).toEqual([[], null, { files: 1, known: 1 }]);
  });
  it('from before a reload can’t be sent again, and that is said', async () => {
    draft.add([file('a')]);
    await settled(draft);
    const next = another();
    await next.resume();
    next.add([file('b')]);
    await settled(next);
    all.drafts.clear();
    await next.change(1, { hasHeader: false });
    expect(next.state.get().lost).toEqual({ files: 2, known: 1 });
    expect(lostText({ files: 2, known: 1 })).toContain('1 of 2 can be sent once more, and you have to choose the other one again');
    expect(lostText({ files: 5, known: 2 })).toContain('the other 3 again');
    expect([lostText({ files: 2, known: 2 }), lostText({ files: 2, known: 0 })]).toEqual([expect.stringMatching(/^They can be sent once more\. What you set/), 'Choose them once more.']);
  });
  it('count as left out when they are gone already', async () => {
    draft.add([file('a')]);
    await settled(draft);
    [...all.drafts.values()][0]!.length = 0;
    await draft.remove(1);
    expect([tables(draft), draft.state.get().lost]).toEqual([[], null]);
  });
});
describe('when too many drafts wait', () => {
  it('makes room with the oldest one of this person', async () => {
    all.does.most = 1;
    const old = newId('import');
    all.drafts.set(old, []);
    all.memory.begin(old);
    all.memory.forget(old);
    all.known.push(old);
    draft.add([file('a')]);
    await settled(draft);
    expect([tables(draft), all.drafts.has(old), all.known.includes(old)]).toEqual([['a'], false, false]);
  });
  it('says so when none of them is known here', async () => {
    all.does.most = 0;
    draft.add([file('a')]);
    await settled(draft);
    expect(draft.state.get().uploads[0]).toMatchObject({ state: 'failed', message: 'busy.' });
  });
});
