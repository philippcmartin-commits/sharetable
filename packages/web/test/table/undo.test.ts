import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Changes } from '../../src/table/Changes.ts';
import { changesOf, forgetChanges } from '../../src/table/openChanges.ts';
import { TableData } from '../../src/table/TableData.ts';
import { forgetUnsettled, saveAgain, unsettled } from '../../src/table/unsettled.ts';
import { FakeServer } from './fakeServer.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
let server: FakeServer;
let data: TableData;
let changes: Changes;
const names = (...ids: string[]) => ids.map((id) => server.find(id)?.fields['fldName']);
const write = (id: string, fields: Record<string, unknown>, ifRevision?: number) => changes.edit([{ id, fields, ...(ifRevision === undefined ? {} : { ifRevision }) }], { label: 'Name', shown: (edit) => edit.fields });
const paste = (count: number) => changes.edit(Array.from({ length: count }, (_, index) => ({ id: `rec${index}`, fields: { fldName: `New ${index}` } })), { label: 'Paste' });
const labels = () => ({ undo: changes.state.get().undo.map(({ label }) => label), redo: changes.state.get().redo.map(({ label }) => label) });
const requests = (method: string, end = '') => server.asked.filter((one) => one.method === method && one.path.endsWith(end)).length;
beforeEach(async () => {
  forgetUnsettled();
  server = new FakeServer(200);
  data = new TableData('appA', 'tblA');
  data.want(0, 150);
  data.show({}, new Set());
  await vi.waitFor(() => { expect(data.at(199)).toBeTruthy(); });
  changes = new Changes({ baseId: 'appA', tableId: 'tblA' });
  changes.attach(data);
});
afterEach(() => { data.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('undo and redo', () => {
  it('take back several changes of the same cell, all the way and back again', async () => {
    for (const name of ['One', 'Two', 'Three']) await write('rec1', { fldName: name });
    const seen: unknown[] = [];
    for (let at = 0; at < 3; at += 1) { await changes.undo(); seen.push(...names('rec1')); }
    for (let at = 0; at < 3; at += 1) { await changes.redo(); seen.push(...names('rec1')); }
    for (let at = 0; at < 3; at += 1) { await changes.undo(); seen.push(...names('rec1')); }
    expect(seen).toEqual(['Two', 'One', 'Name 1', 'One', 'Two', 'Three', 'Two', 'One', 'Name 1']);
  });
  it('never go over what somebody else wrote between two own changes', async () => {
    await write('rec1', { fldName: 'One' });
    server.change('rec1', { fldName: 'Theirs' });
    data.take([structuredClone(server.find('rec1')!)], 900);
    await write('rec1', { fldName: 'Two' });
    await changes.undo();
    expect(names('rec1')).toEqual(['Theirs']);
    await expect(changes.undo()).rejects.toThrow('someone else has changed');
    expect(names('rec1')).toEqual(['Theirs']);
  });
  it('look at each field of a change by itself', async () => {
    await write('rec1', { fldName: 'One', fldNote: 'Mine' });
    await write('rec1', { fldName: 'Two' });
    await changes.undo();
    server.change('rec1', { fldNote: 'Theirs' });
    await expect(changes.undo()).rejects.toThrow('not for 1 of 1 record');
    expect(server.find('rec1')?.fields).toMatchObject({ fldName: 'Name 1', fldNote: 'Theirs' });
  });
  it('keep what is not undone yet when the server can\'t be reached, say how far it got, and go on later', async () => {
    await paste(120);
    server.refuse = (_, body) => (body?.records?.[0].id === 'rec50' ? { code: 'busy' } : null);
    await expect(changes.undo()).rejects.toThrow('"Paste" is only taken back for 50 of 120 records. busy The rest can still be taken back.');
    expect([names('rec49', 'rec50'), labels()]).toEqual([['Name 49', 'New 50'], { undo: ['Paste'], redo: ['Paste'] }]);
    server.refuse = () => null;
    expect(await changes.undo()).toBe('Paste');
    expect([names('rec50', 'rec119'), labels()]).toEqual([['Name 50', 'Name 119'], { undo: [], redo: ['Paste'] }]);
    await changes.redo();
    expect([names('rec0', 'rec119'), labels()]).toEqual([['New 0', 'New 119'], { undo: ['Paste'], redo: [] }]);
  });
  it('stay possible when nothing could be done at all', async () => {
    await write('rec1', { fldName: 'One' });
    server.refuse = () => ({ code: 'busy' });
    await expect(changes.undo()).rejects.toThrow('busy');
    server.refuse = () => null;
    expect([labels().undo, await changes.undo(), names('rec1')]).toEqual([['Name'], 'Name', ['Name 1']]);
  });
  it('leave out only the cells that somebody else has changed since', async () => {
    await paste(120);
    server.change('rec70', { fldName: 'Theirs' });
    await expect(changes.undo()).rejects.toThrow('"Paste" is taken back, but not for 1 of 120 records: someone else has changed the same cells since.');
    expect([names('rec0', 'rec69', 'rec70', 'rec71', 'rec119'), labels()]).toEqual([['Name 0', 'Name 69', 'Theirs', 'Name 71', 'Name 119'], { undo: [], redo: ['Paste'] }]);
  });
  it('take it as done when the answer to an earlier try got lost', async () => {
    await write('rec1', { fldName: 'One' });
    server.change('rec1', { fldName: 'Name 1' });
    expect([await changes.undo(), labels().redo]).toEqual(['Name', ['Name']]);
  });
  it('bring back deleted records in batches, and values without reading each record again', async () => {
    await changes.remove(Array.from({ length: 120 }, (_, index) => `rec${index}`));
    await changes.undo();
    expect([requests('POST', '/restore'), names('rec119')]).toEqual([3, ['Name 119']]);
    await paste(120);
    const before = requests('GET');
    // As if they had left the screen in the meantime.
    changes.attach(new TableData('appA', 'tblA'));
    await changes.undo();
    await changes.redo();
    expect([requests('GET') - before, names('rec119')]).toEqual([0, ['New 119']]);
  });
  it('bring back the others when one record is gone for good', async () => {
    await changes.remove(['rec1', 'rec2', 'rec3']);
    server.trash = server.trash.filter(({ id }) => id !== 'rec2');
    await expect(changes.undo()).rejects.toThrow('not for 1 of 3 records');
    expect(names('rec1', 'rec2', 'rec3')).toEqual(['Name 1', undefined, 'Name 3']);
  });
  it('wait as long as the server asks for', async () => {
    await paste(60);
    vi.useFakeTimers();
    let left = 2;
    server.refuse = () => (left-- > 0 ? { code: 'tooManyRequests', retryAfter: 20 } : null);
    const undone = changes.undo();
    await vi.advanceTimersByTimeAsync(39_000);
    expect([names('rec0'), changes.state.get().busy]).toEqual([['New 0'], 1]);
    await vi.advanceTimersByTimeAsync(2000);
    expect([await undone, names('rec0', 'rec59')]).toEqual(['Paste', ['Name 0', 'Name 59']]);
  });
  it('never take the same change twice when the keys are pressed quickly', async () => {
    await write('rec1', { fldName: 'One' });
    await write('rec2', { fldName: 'Two' });
    expect(await Promise.all([changes.undo(), changes.undo(), changes.undo()])).toEqual(['Name', 'Name', null]);
    expect(names('rec1', 'rec2')).toEqual(['Name 1', 'Name 2']);
  });
  it('know what was saved on another way, for example a file', async () => {
    server.change('rec1', { fldFiles: [{ id: 'attA' }, { id: 'attB' }] });
    changes.adopt('Files', { ...structuredClone(server.find('rec1')!), readAt: 999 }, { fldFiles: [{ id: 'attA' }] });
    await changes.undo();
    expect(server.find('rec1')?.fields['fldFiles']).toEqual([{ id: 'attA' }]);
    await changes.redo();
    expect(server.find('rec1')?.fields['fldFiles']).toEqual([{ id: 'attA' }, { id: 'attB' }]);
  });
});
describe('what waits for a person', () => {
  it('a value that could not be saved is kept until it is, also while another table is open', async () => {
    server.refuse = () => ({ code: 'serverError' });
    await write('rec1', { fldName: 'Half an hour of writing' }, 1);
    expect([data.record('rec1')?.fields['fldName'], unsettled.get().unsaved.map(({ edit }) => edit.fields['fldName'])]).toEqual(['Name 1', ['Half an hour of writing']]);
    changes.attach(data)();
    await saveAgain();
    expect(unsettled.get().unsaved.length).toBe(1);
    server.refuse = () => null;
    await saveAgain();
    expect([names('rec1'), unsettled.get().unsaved, labels().undo]).toEqual([['Half an hour of writing'], [], ['Name']]);
    await changes.undo();
    expect(names('rec1')).toEqual(['Name 1']);
  });
  it('every conflict is asked about, and none if both wrote the same', async () => {
    for (const id of ['rec1', 'rec2', 'rec3']) server.change(id, { fldName: 'Theirs' });
    await Promise.all([write('rec1', { fldName: 'Mine 1' }, 1), write('rec2', { fldName: 'Theirs' }, 1), write('rec3', { fldName: 'Mine 3' }, 1)]);
    expect([unsettled.get().conflicts.map(({ edit }) => edit.id), data.record('rec1')?.fields['fldName']]).toEqual([['rec1', 'rec3'], 'Theirs']);
    await unsettled.get().conflicts[1]?.saveMine();
    expect(names('rec1', 'rec2', 'rec3')).toEqual(['Theirs', 'Theirs', 'Mine 3']);
  });
  it('the undo list of a table stays for the last ten tables, and ends with the session', async () => {
    const own = changesOf({ baseId: 'appA', tableId: 'tblA' });
    await own.edit([{ id: 'rec1', fields: { fldName: 'One' } }]);
    for (let at = 0; at < 9; at += 1) changesOf({ baseId: 'appA', tableId: `tbl${at}` });
    expect(changesOf({ baseId: 'appA', tableId: 'tblA' })).toBe(own);
    for (let at = 0; at < 10; at += 1) changesOf({ baseId: 'appA', tableId: `tblB${at}` });
    expect(changesOf({ baseId: 'appA', tableId: 'tblA' })).not.toBe(own);
    const last = changesOf({ baseId: 'appA', tableId: 'tblA' });
    server.isSlow = true;
    server.refuse = () => ({ code: 'serverError' });
    const late = last.edit([{ id: 'rec1', fields: { fldName: 'Late' } }], { shown: (edit) => edit.fields });
    await vi.waitFor(() => { expect(requests('GET')).toBeGreaterThan(1); });
    forgetChanges();
    server.isSlow = false; server.go();
    await late;
    expect(unsettled.get().unsaved).toEqual([]);
  });
});
