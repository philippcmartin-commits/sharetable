import { describe, expect, it } from 'vitest';
import type { BaseDescription, TableDescription, ViewDescription } from '@toastable/shared';
import type { GridConfig } from '../../src/grid/columns.ts';
import type { MenuItem } from '../../src/parts/Menu.tsx';
import { baseMenu, newTableMenu, tableMenu, viewMenu } from '../../src/structure/placeMenus.ts';
import { fieldMenu } from '../../src/view/fieldMenu.ts';

const nothing = (): void => {};
const labels = (items: readonly MenuItem[]): string[] => items.map(({ label }) => label);
const blocked = (items: readonly MenuItem[]): string[] => items.filter(({ why }) => why).map(({ label }) => label);
const base = { id: 'appA', permissions: [] } as unknown as BaseDescription;
const view = (id: string, more: object = {}) => ({ id, name: id, personal: false, locked: false, state: 'complete', config: { type: 'grid' }, ...more }) as unknown as ViewDescription;
const table = (permissions: string[], ...views: ViewDescription[]) => ({ id: 'tblA', name: 'A', permissions, views, fields: [] }) as unknown as TableDescription;

describe('the menu of a view', () => {
  const [a, b, mine] = [view('a'), view('b'), view('mine', { personal: true })];
  it('offers everything to those who manage views', () => {
    const items = viewMenu(base, table(['view.manage', 'view.personal'], a, b, mine), a, nothing);
    expect(labels(items)).toEqual(['Rename', 'Duplicate', 'Lock', 'Keep for yourself', 'Move up', 'Move down', 'Delete']);
    expect(blocked(items)).toEqual(['Move up']);
  });
  it('leaves shared views alone for everyone else, but not their own', () => {
    const only = table(['view.personal'], a, b, mine);
    expect(labels(viewMenu(base, only, a, nothing))).toEqual(['Duplicate for yourself']);
    expect(labels(viewMenu(base, only, mine, nothing))).toEqual(['Rename', 'Duplicate', 'Lock', 'Move up', 'Move down', 'Delete']);
    expect(viewMenu(base, table([], a), a, nothing)).toEqual([]);
  });
  it('keeps the last view for everyone', () => {
    expect(blocked(viewMenu(base, table(['view.manage', 'view.personal'], a, mine), a, nothing))).toEqual(['Keep for yourself', 'Move up', 'Delete']);
  });
  it('can only delete what can not be read as a whole', () => {
    const hidden = view('hidden', { state: 'partial' });
    expect(blocked(viewMenu(base, table(['view.manage', 'view.personal'], hidden, a), hidden, nothing))).toEqual(['Rename', 'Duplicate', 'Lock', 'Keep for yourself', 'Move up']);
  });
});
describe('the menus of a table and the base', () => {
  it('has the report only for a base that has one, and only for whoever sees all of it', () => {
    expect(labels(baseMenu({ ...base, whole: true, arrived: true } as BaseDescription, nothing, false))).toEqual(['What came along']);
    expect(labels(baseMenu({ ...base, whole: true } as BaseDescription, nothing, false))).toEqual([]);
    expect(labels(baseMenu({ ...base, arrived: true } as BaseDescription, nothing, false))).toEqual([]);
  });
  it('offers the ZIP file only to whoever sees everything and may export', () => {
    const items = (more: object): string[] => labels(baseMenu({ ...base, ...more } as BaseDescription, nothing, false));
    expect(items({ whole: true, permissions: ['export'] })).toEqual(['Download as a ZIP file']);
    expect([items({ whole: true }), items({ permissions: ['export'] })]).toEqual([[], []]);
  });
  it('offers a copy of the base only to whoever sees all of it and may make one beside it', () => {
    const items = (more: object, mayMake: boolean): string[] => labels(baseMenu({ ...base, ...more } as BaseDescription, nothing, mayMake));
    expect(items({ whole: true }, true)).toEqual(['Duplicate base']);
    expect([items({ whole: true }, false), items({ permissions: ['base.manage', 'access.manage'] }, true)]).toEqual([[], ['Name and time zone', 'Colour and logo', 'Move to trash']]);
  });
  it('offers a sync only to those who also manage access', () => {
    const items = (...permissions: string[]): string[] => labels(newTableMenu({ ...base, permissions } as unknown as BaseDescription, nothing));
    expect(items('schema.manage', 'access.manage')).toContain('Sync from another base');
    expect([...items('schema.manage'), ...items('access.manage')]).not.toContain('Sync from another base');
    const ofTable = (...permissions: string[]): string[] => labels(tableMenu({ ...base, tables: [], permissions } as unknown as BaseDescription, table([]), nothing));
    expect([ofTable('access.manage'), ofTable()]).toEqual([['Syncs of this table'], []]);
  });
  it('offers a copy of a table only to those who may make one in the base', () => {
    const items = (more: object): string[] => labels(tableMenu({ ...base, tables: [], ...more } as unknown as BaseDescription, table(['schema.manage']), nothing));
    expect(items({ permissions: ['schema.manage'] })).toContain('Duplicate table');
    expect(items({})).not.toContain('Duplicate table');
  });
  it('are empty without the right to change them', () => {
    expect([tableMenu(base, table(['record.read']), nothing), baseMenu(base, nothing, false)]).toEqual([[], []]);
    expect(labels(tableMenu(base, table(['record.create']), nothing))).toEqual(['Import a CSV file']);
    expect(labels(baseMenu({ ...base, permissions: ['base.manage'] } as BaseDescription, nothing, false))).toEqual(['Name and time zone', 'Colour and logo']);
  });
});
describe('exporting', () => {
  it('is offered to whoever may do it, whatever else they may do', () => {
    const [a, form] = [view('a'), view('form', { config: { type: 'form' } })];
    const reader = table(['record.read', 'export'], a, form);
    expect([tableMenu(base, reader, nothing), viewMenu(base, reader, a, nothing), viewMenu(base, reader, form, nothing)].map(labels)).toEqual([['Export as CSV'], ['Export as CSV'], []]);
    expect(labels(tableMenu(base, table(['schema.manage', 'export']), nothing))).toEqual(['Change table', 'New field', 'Export as CSV', 'Delete table']);
    expect(blocked(viewMenu(base, table(['export'], view('part', { state: 'partial' })), view('part', { state: 'partial' }), nothing))).toEqual(['Export as CSV']);
  });
});
describe('the head of a column', () => {
  const config = { type: 'grid', sort: [], group: [], fields: [] } as unknown as GridConfig;
  const actions = { onChange: nothing, onDescribe: nothing, onDuplicate: nothing, onInsert: nothing, onDelete: nothing, onLinking: nothing };
  const menu = (field: object, isPrimary = false, may = true, sync?: object) => fieldMenu({
    table: { ...table([]), ...(sync ? { sync } : {}) } as TableDescription, config, column: { field: { id: 'fldA', type: 'text', ...field }, isPrimary, width: 1, left: 0 } as never, change: nothing, onSummary: nothing, onWidth: nothing, onDependencies: nothing, actions: may ? actions : null });
  it('only changes the view for those who may not change fields', () => {
    expect(labels(menu({}, false, false))).toEqual(['Sort up', 'Sort down', 'Group by it', 'Summary', 'Width', 'Show dependencies', 'Hide']);
  });
  it('keeps a field that a sync brings, until it is taken out of the sync', () => {
    const from = (fieldId: string) => blocked(menu({}, false, true, { fields: [{ fieldId, goesBack: true }], names: [] }));
    expect([from('fldA'), from('fldB')]).toEqual([['Delete field'], []]);
  });
  it('says why a field can not be changed, and still deletes it', () => {
    expect(blocked(menu({ incomplete: true }))).toEqual(['Change field', 'Change description', 'Duplicate with values', 'Duplicate without values']);
    // What the program fills in has no values to copy.
    expect(labels(menu({ type: 'formula' })).filter((label) => label.startsWith('Duplicate'))).toEqual(['Duplicate without values']);
    expect(blocked(menu({}, true))).toEqual(['Insert to the left', 'Hide', 'Delete field']);
  });
});
