import { describe, expect, it } from 'vitest';
import type { DependencyItem, Id } from '@sharetable/shared';
import { lineOf } from '../../src/dependencies/lines.ts';
import { pathOf } from '../../src/state/place.ts';

const base = 'appA' as Id<'base'>;
const line = (item: object, way: 'usedBy' | 'uses' = 'usedBy') => {
  const { to, ...rest } = lineOf(item as DependencyItem, way, base);
  return { ...rest, to: to && pathOf(to) };
};
const table = { id: 'tblA', name: 'Projects' };
describe('where a line leads', () => {
  it('to the table of a field, to a view, to the rules', () => {
    expect(line({ kind: 'table', ...table }).to).toBe('/appA/tblA');
    expect(line({ kind: 'field', id: 'fldA', name: 'Total', type: 'formula', table, roles: ['formula'], more: false }).to).toBe('/appA/tblA');
    expect(line({ kind: 'view', id: 'viwA', name: 'Open', type: 'grid', table, personal: true, roles: ['sort'] })).toMatchObject({ to: '/appA/tblA/viwA', notes: ['Only yours'], does: ['Sorts by it'] });
    expect(line({ kind: 'rule', id: 'rulA', table, who: { type: 'role', id: 'editor' }, whoName: null, access: 'hidden' })).toMatchObject({ to: '/appA/access', name: 'Editor', does: ['Can’t see it'] });
  });
  it('to a page as people see it, and to the draft only if it stands nowhere else', () => {
    const page = (versions: string) => line({ kind: 'page', id: 'pagA', name: 'List', type: 'list', interface: { id: 'itfA', name: 'Desk' }, versions, mayBuild: true, roles: ['shown'] });
    expect([page('published').to, page('both').to, page('draft').to]).toEqual(['/i/appA/itfA/pagA', '/i/appA/itfA/pagA', '/i/appA/itfA/pagA?build=1']);
    expect([page('published').notes, page('both').notes, page('draft').notes]).toEqual([['Published'], ['Published and draft'], ['Draft']]);
  });
  it('to the place of an extension beside the tables', () => {
    expect(line({ kind: 'extension', id: 'exlAAAAAAAAAAAAAA', name: 'Budget wheel', extension: 'Wheel', roles: ['field'] })).toMatchObject({ to: '/appA/exlAAAAAAAAAAAAAA', where: 'Wheel' });
  });
  it('to the other base of a sync, and nowhere if it can not be opened', () => {
    const sync = { kind: 'sync', id: 'synA', side: 'source', roles: ['synced', 'condition'], goesBack: true };
    const other = { baseId: 'appB', baseName: 'Sales', tableId: 'tblB', tableName: 'Orders' };
    expect(line({ ...sync, other, field: { id: 'fldB', name: 'Price' } })).toMatchObject({ name: 'Price', where: 'Orders, Sales', to: '/appB/tblB', next: { baseId: 'appB', fieldId: 'fldB' }, does: ['Gets its values from here', 'Goes by it to choose the records'] });
    expect(line({ ...sync, other, field: { id: 'fldB', name: 'Price' } }, 'uses').does).toEqual(['Changes made there come back here']);
    expect(line({ ...sync, other: null, field: null })).toMatchObject({ name: 'A table that you can’t open', where: null, to: null, next: null });
  });
});
describe('what a line says', () => {
  it('has other words for the two directions', () => {
    const field = { kind: 'field', id: 'fldA', name: 'Total', type: 'rollup', table, roles: ['target'], more: true };
    expect([line(field).does, line(field, 'uses').does]).toEqual([['Shows its values'], ['Brings the values']]);
    expect(line(field).next).toEqual({ baseId: 'appA', fieldId: 'fldA', name: 'Total' });
    expect(line({ ...field, more: false }).next).toBeNull();
  });
  it('names the steps of an automation as its editor does, and says when one stands only in the draft', () => {
    const spot = { role: 'write', stepId: 'stpA', number: '2', type: 'updateRecord', description: '', versions: 'draft' };
    const automation = { kind: 'automation', id: 'wflA', name: 'Greeting', state: 'off', versions: 'both', spots: [{ ...spot, role: 'trigger', stepId: null, number: '', type: 'cellChanged', versions: 'both' }, spot, { ...spot, stepId: 'stpB', number: '2a.1', description: 'Note it' }] };
    expect(line(automation)).toMatchObject({ to: '/appA/automations/wflA', notes: ['Published and draft', 'Switched off'], does: [], spots: [
      { name: 'When one field changes from something to something', does: 'Waits for it', note: null }, { name: '2 Change a record', does: 'Writes into it', note: 'Draft' }, { name: '2a.1 Note it', note: 'Draft' }] });
    expect(line({ ...automation, state: 'on', spots: [] }, 'uses')).toMatchObject({ notes: ['Published and draft'], does: ['Is started by this button'] });
  });
});
