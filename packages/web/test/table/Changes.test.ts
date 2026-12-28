import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Changes } from '../../src/table/Changes.ts';
import { forgetUnsettled, unsettled } from '../../src/table/unsettled.ts';
import { TableData } from '../../src/table/TableData.ts';
import { FakeServer } from './fakeServer.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
let server: FakeServer;
let data: TableData;
let changes: Changes;
const conflicts = () => unsettled.get().conflicts;
const names = (...ids: string[]) => ids.map((id) => server.find(id)?.fields['fldName']);
const edits = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `rec${index}`, fields: { fldName: `New ${index}` } }));
beforeEach(async () => {
  forgetUnsettled();
  server = new FakeServer(200);
  data = new TableData('appA', 'tblA');
  data.want(0, 150);
  data.show({}, new Set());
  await vi.waitFor(() => { expect(data.at(149)).toBeTruthy(); });
  changes = new Changes({ baseId: 'appA', tableId: 'tblA' });
  changes.attach(data);
});
afterEach(() => { data.close(); vi.unstubAllGlobals(); });

describe('changing records', () => {
  it('shows the new value before the server has answered', async () => {
    server.isSlow = true;
    const saved = changes.edit([{ id: 'rec1', fields: { fldName: 'New' } }], { shown: ({ fields }) => fields });
    expect([data.record('rec1')?.fields['fldName'], [...changes.state.get().pending]]).toEqual(['New', ['rec1 fldName']]);
    await vi.waitFor(() => { server.go(); expect(changes.state.get().busy).toBe(0); });
    await saved;
    expect(changes.state.get().pending.size).toBe(0);
  });
  it('never shows an older own value again when several changes of a cell are answered one after the other', async () => {
    server.isSlow = true;
    const seen: unknown[] = [];
    const stop = data.state.subscribe(() => { const now = data.record('rec1')?.fields['fldName']; if (now !== seen.at(-1)) seen.push(now); });
    const all = ['One', 'Two', 'Three'].map((fldName) => changes.edit([{ id: 'rec1', fields: { fldName } }], { shown: ({ fields }) => fields }));
    let isDone = false;
    void all[0]?.then(() => { isDone = true; });
    await vi.waitFor(() => { server.go(); expect(isDone).toBe(true); });
    expect([...changes.state.get().pending]).toEqual(['rec1 fldName']);
    await vi.waitFor(() => { server.go(); expect(changes.state.get().busy).toBe(0); });
    await Promise.all(all);
    stop();
    expect([seen, names('rec1'), changes.state.get().pending.size]).toEqual([['One', 'Two', 'Three'], ['Three'], 0]);
  });
  it('keeps the later value on the screen when an earlier one is refused, and says whether something was saved', async () => {
    server.refuse = (_, body) => (body?.records?.[0].fields.fldName === 'Bad' ? { code: 'invalidValue' } : null);
    const [bad, good] = ['Bad', 'Good'].map((fldName) => changes.edit([{ id: 'rec1', fields: { fldName } }], { shown: ({ fields }) => fields }));
    await expect(bad).rejects.toThrow();
    expect(data.record('rec1')?.fields['fldName']).toBe('Good');
    expect([await good, names('rec1')]).toEqual([true, ['Good']]);
    server.refuse = () => ({ code: 'offline' });
    vi.useFakeTimers();
    const lost = changes.edit([{ id: 'rec1', fields: { fldName: 'Lost' } }], { shown: ({ fields }) => fields });
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect([await lost, data.record('rec1')?.fields['fldName'], unsettled.get().unsaved.length]).toEqual([false, 'Good', 1]);
  });
  it('puts back what was refused, and says so', async () => {
    server.refuse = () => ({ code: 'invalidValue' });
    await expect(changes.edit([{ id: 'rec1', fields: { fldName: null } }], { shown: ({ fields }) => fields })).rejects.toMatchObject({ saved: 0, total: 1 });
    expect([data.record('rec1')?.fields['fldName'], changes.state.get().undo.length, unsettled.get().unsaved]).toEqual(['Name 1', 0, []]);
  });
  it('keeps every value when the session is over, not only text', async () => {
    server.refuse = () => ({ code: 'notSignedIn' });
    expect(await changes.edit([{ id: 'rec1', fields: { fldName: 7 } }], { shown: ({ fields }) => fields })).toBe(false);
    expect(unsettled.get().unsaved.map(({ edit }) => edit.fields)).toEqual([{ fldName: 7 }]);
  });
  it('keeps what somebody wrote when the server refuses it, until it is saved', async () => {
    server.refuse = () => ({ code: 'invalidValue' });
    expect(await changes.edit([{ id: 'rec1', fields: { fldName: 'Written' } }], { shown: ({ fields }) => fields })).toBe(false);
    const [kept] = unsettled.get().unsaved;
    expect([data.record('rec1')?.fields['fldName'], kept?.edit.fields]).toEqual(['Name 1', { fldName: 'Written' }]);
    server.refuse = () => null;
    expect([await kept?.again(), names('rec1'), unsettled.get().unsaved]).toEqual([true, ['Written'], []]);
  });
  it('undoes and repeats a change of many records', async () => {
    await changes.edit(edits(120), { label: 'Paste' });
    expect([names('rec0', 'rec119'), server.asked.filter(({ method }) => method === 'PATCH').length]).toEqual([['New 0', 'New 119'], 3]);
    expect(await changes.undo()).toBe('Paste');
    expect(names('rec0', 'rec119')).toEqual(['Name 0', 'Name 119']);
    expect(await changes.redo()).toBe('Paste');
    expect(names('rec0', 'rec119')).toEqual(['New 0', 'New 119']);
    await changes.undo();
    expect([names('rec60'), await changes.undo()]).toEqual([['Name 60'], null]);
  });
  it('stops at a batch that is refused, says how far it got, and undo takes back that part', async () => {
    server.refuse = (_, body) => (body.records?.[0].id === 'rec50' ? { code: 'invalidValue', path: ['records', 2, 'fields', 'fldName'] } : null);
    await expect(changes.edit(edits(120))).rejects.toMatchObject({ saved: 50, total: 120, recordId: 'rec52', fieldId: 'fldName' });
    server.refuse = () => null;
    expect(names('rec49', 'rec50', 'rec119')).toEqual(['New 49', 'Name 50', 'Name 119']);
    await changes.undo();
    expect(names('rec49', 'rec50')).toEqual(['Name 49', 'Name 50']);
  });
  it('asks when someone else was faster, and saves the own value only when told to', async () => {
    server.find('rec1')!.fields['fldName'] = 'Theirs';
    server.refuse = (_, body) => (body?.records?.[0].ifRevision === 1 ? { code: 'conflict' } : null);
    expect(await changes.edit([{ id: 'rec1', fields: { fldName: 'Mine' }, ifRevision: 1 }], { shown: ({ fields }) => fields })).toBe(false);
    expect([conflicts().length, conflicts()[0]?.theirs?.fields['fldName'], data.record('rec1')?.fields['fldName'], names('rec1')]).toEqual([1, 'Theirs', 'Theirs', ['Theirs']]);
    await conflicts()[0]?.saveMine();
    expect(names('rec1')).toEqual(['Mine']);
    await changes.undo();
    expect(names('rec1')).toEqual(['Theirs']);
  });
  it('does not undo over the change of someone else', async () => {
    await changes.edit([{ id: 'rec1', fields: { fldName: 'Mine' } }]);
    server.change('rec1', { fldName: 'Theirs' });
    await expect(changes.undo()).rejects.toThrow('someone else has changed');
    expect([names('rec1'), changes.state.get().undo]).toEqual([['Theirs'], []]);
  });
  it('undoes new and deleted records', async () => {
    const [one] = await changes.create([{ fldName: 'Fresh' }]);
    expect(names(one?.id ?? '')).toEqual(['Fresh']);
    await changes.undo();
    expect(server.find(one?.id ?? '')).toBeUndefined();
    await changes.redo();
    expect(names(one?.id ?? '')).toEqual(['Fresh']);
    await changes.remove(['rec1', 'rec2']);
    expect(server.records.some(({ id }) => id === 'rec1')).toBe(false);
    await changes.undo();
    expect(names('rec1', 'rec2')).toEqual(['Name 1', 'Name 2']);
  });
  it('takes back edits and new records of one paste together, and only the change it was asked for', async () => {
    const part = Symbol('paste');
    await changes.edit(edits(2), { label: 'Paste', part });
    const [fresh] = await changes.create([{ fldName: 'Fresh' }], { label: 'Paste', part });
    const [paste] = changes.state.get().undo;
    await changes.edit([{ id: 'rec5', fields: { fldName: 'Later' } }]);
    await expect(changes.undo(paste)).rejects.toThrow('Something else was changed');
    expect([changes.state.get().undo.length, names('rec5')]).toEqual([2, ['Later']]);
    await changes.undo();
    expect(await changes.undo(paste)).toBe('Paste');
    expect([names('rec0', 'rec1'), server.find(fresh?.id ?? ''), changes.state.get().undo.length]).toEqual([['Name 0', 'Name 1'], undefined, 0]);
    await changes.redo();
    expect(names('rec0', 'rec1', fresh?.id ?? '')).toEqual(['New 0', 'New 1', 'Fresh']);
  });
  it('knows the old value of a field that is not on the screen', async () => {
    server.find('rec1')!.fields['fldHidden'] = 'Kept';
    await changes.edit([{ id: 'rec1', fields: { fldHidden: 'New' } }]);
    await changes.undo();
    expect(server.find('rec1')?.fields['fldHidden']).toBe('Kept');
  });
  it('saves in the order in which things were done', async () => {
    server.isSlow = true;
    const both = Promise.all([changes.edit([{ id: 'rec1', fields: { fldName: 'First' } }]), changes.edit([{ id: 'rec1', fields: { fldName: 'Second' } }])]);
    await vi.waitFor(() => { server.go(); expect(changes.state.get().busy).toBe(0); });
    await both;
    expect(names('rec1')).toEqual(['Second']);
    server.isSlow = false;
    await changes.undo();
    expect(names('rec1')).toEqual(['First']);
  });
});
