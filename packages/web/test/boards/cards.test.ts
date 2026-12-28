import { describe, expect, it } from 'vitest';
import type { BaseDescription, TableDescription } from '@sharetable/shared';
import { cardFields, coverOf, filled, firstFields, namerOf } from '../../src/boards/cards/cardFields.ts';
import { Tops } from '../../src/boards/cards/Tops.ts';
import { lackOf } from '../../src/boards/fits.ts';
import type { ListConfig } from '../../src/table/viewConfig.ts';

const fields = [
  ['fldName', 'text', {}], ['fldState', 'singleSelect', { options: [] }], ['fldOk', 'checkbox', {}], ['fldFiles', 'attachment', {}], ['fldDay', 'date', { format: 'iso' }],
  ['fldMany', 'link', { single: false }], ['fldOne', 'link', { single: true }], ['fldFormula', 'formula', { result: 'date', timeZone: 'UTC' }], ['fldText', 'formula', { result: 'text', timeZone: 'UTC' }],
].map(([id, type, options]) => ({ id, type, options, name: id }));
const table = { id: 'tblA', primaryFieldId: 'fldName', fields } as unknown as TableDescription;
const base = { timeZone: 'UTC', tables: [table] } as unknown as BaseDescription;
const config = (more: object) => ({ filter: null, sort: [], fields: [], color: null, ...more }) as unknown as ListConfig;

describe('a card', () => {
  it('shows the visible fields that have something in them, without the name and what the board shows itself', () => {
    const shown = [{ fieldId: 'fldDay', hidden: false }, { fieldId: 'fldState', hidden: false }, { fieldId: 'fldOk', hidden: false }, ...['fldFiles', 'fldMany', 'fldOne', 'fldFormula', 'fldText'].map((fieldId) => ({ fieldId, hidden: true }))];
    const all = cardFields(table, base, config({ type: 'gallery', fields: shown }), ['fldState', null]);
    expect(all.map(({ field }) => field.id)).toEqual(['fldDay', 'fldOk']);
    expect(filled(all, { fldDay: '2026-04-03', fldOk: null }).map(({ field }) => field.id)).toEqual(['fldDay']);
  });
  it('has a name in any case', () => {
    const name = namerOf(table, base);
    expect([name({ fldName: 'Harbour' }), name({}), namerOf({ ...table, primaryFieldId: null }, base)({ fldName: 'Harbour' })]).toEqual(['Harbour', 'Unnamed record', 'Unnamed record']);
  });
  it('takes the first picture as its cover, never an SVG', () => {
    const file = (filename: string, type: string) => ({ id: filename, filename, type, size: 1, url: `/${filename}` });
    expect(coverOf('fldFiles', { fldFiles: [file('a.pdf', 'application/pdf'), file('b.svg', 'image/svg+xml'), file('c.png', 'image/png'), file('d.png', 'image/png')] })?.filename).toBe('c.png');
    expect([coverOf('fldFiles', {}), coverOf(null, {})]).toEqual([null, null]);
  });
});
describe('a view with many fields', () => {
  it('shows the first visible ones on a card', () => {
    const fields = ['fldName', 'fldA', 'fldB', 'fldC', 'fldD'].map((id) => ({ id, type: 'text', options: {} }));
    const shown = [{ fieldId: 'fldD', hidden: false }, { fieldId: 'fldA', hidden: true }, { fieldId: 'fldName', hidden: false }, { fieldId: 'fldC', hidden: false }, { fieldId: 'fldB', hidden: false }];
    const left = firstFields({ fields, primaryFieldId: 'fldName' } as unknown as TableDescription, shown as never, 2);
    expect(left.filter(({ hidden }) => !hidden).map(({ fieldId }) => fieldId)).toEqual(['fldD', 'fldC', 'fldName']);
    expect(left.length).toBe(5);
  });
  it('does not count what the board shows in another way', () => {
    const fields = ['fldName', 'fldA', 'fldB', 'fldC', 'fldD'].map((id) => ({ id, type: 'text', options: {} }));
    const left = firstFields({ fields, primaryFieldId: 'fldName' } as unknown as TableDescription, [], 2, ['fldA', null]);
    expect(left.filter(({ hidden }) => hidden).map(({ fieldId }) => fieldId)).toEqual(['fldD']);
  });
});
describe('what a view lacks', () => {
  it('a field that is gone or of another kind', () => {
    const lack = (more: object) => lackOf(config(more), table, base);
    expect([lack({ type: 'kanban', stackFieldId: 'fldState' }), lack({ type: 'kanban', stackFieldId: 'fldOne' })]).toEqual([null, null]);
    expect([lack({ type: 'kanban', stackFieldId: 'fldMany' }), lack({ type: 'kanban', stackFieldId: 'fldGone' })]).toEqual([{ part: 'stack', why: 'unfit' }, { part: 'stack', why: 'missing' }]);
    expect(lack({ type: 'calendar', startFieldId: 'fldDay', endFieldId: null })).toBe(null);
    expect(lack({ type: 'timeline', startFieldId: 'fldFormula', endFieldId: 'fldText' })).toEqual({ part: 'end', why: 'unfit' });
    expect([lack({ type: 'calendar', startFieldId: 'fldGone', endFieldId: 'fldGone' }), lack({ type: 'gallery', coverFieldId: 'fldGone' })]).toEqual([{ part: 'start', why: 'missing' }, null]);
  });
});
describe('rows of different heights', () => {
  it('begin where those above them end', () => {
    const tops = new Tops(5, 100);
    expect([tops.set(1, 150), tops.set(3, 40), tops.set(3, 60), tops.set(9, 10)]).toEqual([50, -60, 20, 0]);
    // 100, 150, 100, 60, 100
    expect([[0, 1, 2, 3, 4, 5].map((index) => tops.topOf(index)), tops.height]).toEqual([[0, 100, 250, 350, 410, 510], 510]);
    expect([0, 99, 100, 249, 250, 409, 410, 509, 5000, -5].map((y) => tops.indexAt(y))).toEqual([0, 0, 1, 1, 2, 3, 4, 4, 4, 0]);
  });
  it('are found in long lists too, and there can be none', () => {
    const tops = new Tops(10_000, 80);
    tops.set(0, 100); tops.set(4999, 60);
    expect([tops.topOf(5000), tops.indexAt(400_000), tops.indexAt(399_999), tops.height]).toEqual([400_000, 5000, 4999, 800_000]);
    expect([new Tops(0, 80).indexAt(10), new Tops(0, 80).height]).toEqual([-1, 0]);
  });
});
