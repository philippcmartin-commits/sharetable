import { describe, expect, it } from 'vitest';
import type { BaseDescription, Condition, Id, TableDescription } from '@sharetable/shared';
import { asGroup, hasLost, ownFilterText, readOwnFilter, withCondition } from '../../src/interfaces/ownFilter.ts';

const table = { id: 'tblA', fields: [['fldName', 'text', {}], ['fldState', 'singleSelect', { options: [{ id: 'selA', name: 'Open', color: 'red' }] }], ['fldStart', 'date', { format: 'local' }]]
  .map(([id, type, options]) => ({ id, type, options, access: 'editable' })) } as unknown as TableDescription;
const base = { id: 'app~itf~pag~~', timeZone: 'Europe/Berlin', tables: [table] } as unknown as BaseDescription;
const read = (text: string | null) => readOwnFilter(text, base, table);
const open = { fieldId: 'fldState', operator: 'isAnyOf', value: ['selA'] } as unknown as Condition;
const named = { fieldId: 'fldName', operator: 'contains', value: 'x' } as unknown as Condition;

describe('what a reader has chosen, in the address', () => {
  it('comes back as it was written', () => {
    const empty = { fieldId: 'fldName', operator: 'isEmpty' } as unknown as Condition;
    expect(ownFilterText([open, empty])).toBe('[["fldState","isAnyOf",["selA"]],["fldName","isEmpty"]]');
    expect(read(ownFilterText([open, empty]))).toEqual([open, empty]);
    expect(ownFilterText([])).toBeNull();
  });
  it('can have two ends of a period on the same field, but no condition twice', () => {
    const day = (date: string) => ({ mode: 'exactDate', date, timeZone: 'Europe/Berlin' });
    expect(read(JSON.stringify([['fldStart', 'gte', day('2026-03-01')], ['fldStart', 'lte', day('2026-03-31')], ['fldStart', 'lte', day('2026-02-01')]]))).toEqual([
      { fieldId: 'fldStart', operator: 'gte', value: day('2026-03-01') }, { fieldId: 'fldStart', operator: 'lte', value: day('2026-02-01') }]);
  });
  it('leaves out what does not fit this page, whoever wrote the address', () => {
    for (const text of [null, '', 'nonsense', '{}', '5', '[5,null,"x"]', '[["fldSecret","is","x"]]', '[["fldName","hasAnyOf",["x"]]]', '[["fldName","is"]]', '[["fldState","isAnyOf",[1]]]', '[["fldState","isAnyOf",[]]]', '[["fldName","constructor","x"]]']) expect(read(text)).toEqual([]);
    expect(read('[["fldSecret","is","x"],["fldName","contains","x"]]')).toEqual([named]);
  });
});
describe('what was left out', () => {
  it('is noticed, because more would be shown than was asked for', () => {
    const lost = (text: string | null) => hasLost(text, read(text));
    expect([lost(null), lost(ownFilterText([open, named]))]).toEqual([false, false]);
    for (const text of ['', 'nonsense', '[]', '[["fldGone","is","x"]]', '[["fldGone","is","x"],["fldName","contains","x"]]']) expect(lost(text), text).toBe(true);
  });
});
describe('choosing', () => {
  it('changes a condition in its place, adds one at the end and takes one away', () => {
    const other = { ...open, value: ['selB'] } as unknown as Condition;
    expect(withCondition([open, named], open.fieldId, other)).toEqual([other, named]);
    expect(withCondition([open], named.fieldId, named)).toEqual([open, named]);
    expect(withCondition([open, named], 'fldState' as Id<'field'>, null)).toEqual([named]);
    expect(asGroup([])).toBeNull();
    expect(asGroup([open, named])).toEqual({ match: 'all', items: [open, named] });
  });
});
