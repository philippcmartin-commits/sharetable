import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FieldDescription } from '@sharetable/shared';
import { behindPage } from '../../src/api/door.ts';
import { Changes } from '../../src/table/Changes.ts';
import { mayDuplicate, needFew, saidOfCopies } from '../../src/table/duplicating.ts';
import { FakeServer } from './fakeServer.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
let server: FakeServer;
let changes: Changes;
beforeEach(() => { server = new FakeServer(120); changes = new Changes({ baseId: 'appA', tableId: 'tblA' }); });
afterEach(() => { vi.unstubAllGlobals(); });
const idsOf = (count: number): string[] => Array.from({ length: count }, (_, index) => `rec${index}`);
const ids = idsOf(120);

it('copies of many records are one step to take back and one to do again', async () => {
  const { records, leftOut } = await changes.duplicate(ids);
  expect([records.length, leftOut, server.asked.map(({ body }) => body.ids.length), changes.state.get().undo.length]).toEqual([120, ['fldLink'], [50, 50, 20], 1]);
  await changes.undo();
  expect([server.records.map(({ id }) => id), changes.state.get().undo.length]).toEqual([ids, 0]);
  await changes.redo();
  expect(server.records).toHaveLength(240);
});
it('says how many there are when it stops in the middle, and those can be taken back', async () => {
  server.refuse = (_, body) => (body.ids?.includes('rec60') ? { code: 'notAllowed' } : null);
  await expect(changes.duplicate(ids)).rejects.toMatchObject({ saved: 50, total: 120 });
  await changes.undo();
  expect(server.records).toHaveLength(120);
});
it('is offered to those who may make records, on a page only if every field there can be filled in', () => {
  const page = behindPage({ baseId: 'appA', interfaceId: 'itfA', pageId: 'pagA', item: null, isDraft: false });
  const table = (...fields: [FieldDescription['type'], FieldDescription['access']][]) => ({ permissions: ['record.create' as const], fields: fields.map(([type, access]) => ({ type, access }) as FieldDescription) });
  const [all, some] = [table(['text', 'editable'], ['formula', 'readOnly']), table(['text', 'editable'], ['number', 'readOnly'])];
  expect([mayDuplicate(all, 'appA'), mayDuplicate(some, 'appA'), mayDuplicate(all, page), mayDuplicate(some, page)]).toEqual([true, true, true, false]);
  expect(mayDuplicate({ ...all, permissions: ['record.update'] }, 'appA')).toBe(false);
});
it('names what did not come along', () => {
  const table = { fields: [{ id: 'fldA', name: 'Contract' }, { id: 'fldB', name: 'Name' }] as unknown as FieldDescription[] };
  expect(saidOfCopies(table, 1, [])).toBe('1 record duplicated');
  expect(saidOfCopies(table, 2, ['fldA'])).toBe('2 records duplicated. Not everything in Contract came along. What can only be linked once, for example, stays with the original.');
});
it('takes no more than it can do in a while', () => {
  expect(() => { needFew(idsOf(1000)); }).not.toThrow();
  expect(() => { needFew(idsOf(1001)); }).toThrow('At most');
});
