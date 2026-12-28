import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BaseDescription, FieldDescription, TableDescription } from '@sharetable/shared';
import { behindPage } from '../../src/api/door.ts';
import { mayAddLinked, mayAddOption, whyNoLinked } from '../../src/fields/newItems.ts';
import { homeOf, settle } from '../../src/state/homes.ts';
import { Changes } from '../../src/table/Changes.ts';
import { saveCell } from '../../src/table/saveCell.ts';
import { FakeServer } from './fakeServer.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
let server: FakeServer;
let changes: Changes;
const status = { id: 'fldStatus', name: 'Status', type: 'multiSelect', access: 'editable', options: { options: [{ id: 'selA', name: 'Open', color: 'red' }] } } as unknown as FieldDescription;
const link = { id: 'fldLink', name: 'Tasks', type: 'link', access: 'editable', options: { tableId: 'tblB' } } as unknown as FieldDescription;
type Rights = TableDescription['permissions'];
/** A base with two tables: what may the person do in the first and in the second? */
function rights(own: Rights, other: Rights, first: Partial<FieldDescription> = {}, more: Partial<TableDescription> = {}, id = 'appA'): void {
  const name = { id: 'fldTitle', name: 'Title', type: 'text', access: 'editable', options: {}, ...first };
  settle({ id, tables: [{ id: 'tblA', name: 'Projects', permissions: own, fields: [status, link], ...more }, { id: 'tblB', name: 'Tasks', permissions: other, primaryFieldId: 'fldTitle', fields: [name] }] } as unknown as BaseDescription);
}
const home = () => homeOf(link)!;
beforeEach(() => { server = new FakeServer(3); changes = new Changes({ baseId: 'appA', tableId: 'tblA' }); rights(['record.update'], ['record.create', 'record.delete']); });
afterEach(() => { vi.unstubAllGlobals(); });

it('a new record is made and linked in one request, and one step takes both back and does both again', async () => {
  await saveCell(changes, 'rec1', link, [{ id: 'rec2', name: 'Two' }, { name: 'Roof' }], 1);
  const asked = server.asked.filter(({ method }) => method !== 'GET').map(({ path, body }) => [path.replace(/^.*tables/, ''), body]);
  expect(asked).toEqual([['/tblA/records/rec1/fields/fldLink/new', { links: [{ id: 'rec2' }, { name: 'Roof' }], ifRevision: 1 }]]);
  const linked = () => (server.find('rec1')?.fields['fldLink'] as { id: string }[] | null)?.length ?? 0;
  expect([linked(), server.records.length, changes.state.get().undo.length]).toEqual([2, 4, 1]);
  await changes.undo();
  expect([linked(), server.records.length]).toEqual([0, 3]);
  expect(server.asked.at(-1)?.path).toContain('/tables/tblB/records/delete');
  await changes.redo();
  expect([linked(), server.records.length]).toEqual([2, 4]);
});
it('without the right to delete there, taking it back only takes the link away', async () => {
  rights(['record.update'], ['record.create']);
  await saveCell(changes, 'rec1', link, [{ name: 'Roof' }]);
  await changes.undo();
  expect([server.find('rec1')?.fields['fldLink'], server.records.length]).toEqual([null, 4]);
});
it('a new option goes by its name, the others by their ID', async () => {
  await saveCell(changes, 'rec1', status, ['selA', { name: 'Waiting' }]);
  await saveCell(changes, 'rec1', status, ['selA']);
  expect(server.asked.filter(({ method }) => method === 'PATCH').map(({ body }) => [body.convertText, body.records[0].fields.fldStatus])).toEqual([[true, ['selA', 'Waiting']], [false, ['selA']]]);
});
it('is only offered to those who can do it', () => {
  expect([mayAddOption(home(), status), mayAddLinked(home(), link)]).toEqual([false, true]);
  rights(['schema.manage'], ['record.update']);
  expect([mayAddOption(home(), status), mayAddLinked(home(), link)]).toEqual([true, false]);
  const sync = (mayAddOptions: boolean) => ({ sync: { mayAddOptions, fields: [{ fieldId: 'fldStatus', goesBack: true }] } as unknown as NonNullable<TableDescription['sync']> });
  rights(['schema.manage'], ['record.create'], { access: 'readOnly' }, sync(false));
  expect([mayAddOption(home(), status), mayAddLinked(home(), link)]).toEqual([false, false]);
  rights(['schema.manage'], ['record.create'], { type: 'number' } as Partial<FieldDescription>, sync(true));
  expect([mayAddOption(home(), status), mayAddLinked(home(), link)]).toEqual([true, false]);
  // Behind a page the server says so, together with the choices.
  rights([], ['record.create'], {}, {}, behindPage({ baseId: 'appA', interfaceId: 'itfA', pageId: 'pagA', item: null, isDraft: false }));
  expect(mayAddLinked(home(), link)).toBe(false);
});
it('says why, if the linked table is a copy that takes no new records', () => {
  const copyOf = (mayCreate: boolean, goesBack: boolean, permissions: Rights, access: string) => settle({ id: 'appA', tables: [{ id: 'tblA', name: 'Projects', permissions: [], fields: [link] }, { id: 'tblB', name: 'Tasks', permissions, primaryFieldId: 'fldTitle',
    fields: [{ id: 'fldTitle', name: 'Title', type: 'text', access, options: {} }], sync: { mayCreate, fields: [{ fieldId: 'fldTitle', goesBack }] } }] } as unknown as BaseDescription);
  copyOf(false, true, ['record.update'], 'editable');
  expect([mayAddLinked(home(), link), whyNoLinked(home(), link)]).toEqual([false, 'A new record in "Tasks" can only be made in the other base that it comes from.']);
  copyOf(true, false, ['record.create'], 'readOnly');
  expect(whyNoLinked(home(), link)).toMatch(/other base/);
  copyOf(true, true, ['record.create'], 'editable');
  expect([mayAddLinked(home(), link), whyNoLinked(home(), link)]).toEqual([true, undefined]);
  // Without a sync the role is the reason, as everywhere.
  rights(['record.update'], ['record.update']);
  expect(whyNoLinked(home(), link)).toBeUndefined();
});
