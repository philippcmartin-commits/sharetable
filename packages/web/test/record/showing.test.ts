import { describe, expect, it } from 'vitest';
import type { ApiRecord, BaseDescription, FieldDescription, FilterGroup, ReadCell } from '@toastable/shared';
import { hiddenFields, isElsewhere, typedValue } from '../../src/record/showing.ts';

const field = (id: string, type: string, options: object = {}) => ({ id, type, name: id, access: 'editable', options }) as unknown as FieldDescription;
const fields = [
  field('fldName', 'text'), field('fldPrice', 'number', { decimals: 2 }), field('fldState', 'singleSelect', { options: [{ id: 'optOpen', name: 'Open', color: 'red' }] }), field('fldOwner', 'user', { multiple: false }),
  field('fldLink', 'link', { tableId: 'tblB' }), field('fldTowns', 'lookup', { linkFieldId: 'fldLink', targetFieldId: 'fldTown' }), field('fldDue', 'date', { format: 'iso' }), field('fldNote', 'longText'),
];
const table = { id: 'tblA', fields };
const base = { timeZone: 'Europe/Berlin', tables: [table, { id: 'tblB', fields: [field('fldTown', 'text')] }] } as unknown as BaseDescription;
const NOW = Date.parse('2026-05-20T12:00:00Z');
const all = (...items: object[]) => ({ match: 'all', items }) as unknown as FilterGroup;
const shown = (showIf: FilterGroup) => [{ fieldId: 'fldNote', hidden: false, showIf }] as never;
const hides = (showIf: FilterGroup, cells: Record<string, unknown>, more: Partial<ApiRecord> = {}, decided: string[] | null = []) =>
  [...hiddenFields({ base, table } as never, shown(showIf), { id: 'recA', createdAt: '', fields: cells as Record<string, ReadCell>, ...more } as never, decided, NOW)];

describe('a field with a condition', () => {
  it.each([
    ['text', { fieldId: 'fldName', operator: 'contains', value: 'roof' }, { fldName: 'The Roof' }, { fldName: 'Door' }],
    ['a number', { fieldId: 'fldPrice', operator: 'gt', value: 10 }, { fldPrice: 11 }, { fldPrice: 10 }],
    ['nothing', { fieldId: 'fldPrice', operator: 'isNotEmpty' }, { fldPrice: 0 }, { fldPrice: null }],
    ['an option', { fieldId: 'fldState', operator: 'isAnyOf', value: ['optOpen'] }, { fldState: { id: 'optOpen', name: 'Open', color: 'red' } }, {}],
    ['a person', { fieldId: 'fldOwner', operator: 'isAnyOf', value: ['usrA'] }, { fldOwner: { id: 'usrA', name: 'Ada' } }, { fldOwner: { id: 'usrB', name: 'Bea' } }],
    ['the name of a linked record', { fieldId: 'fldLink', operator: 'contains', value: 'harb' }, { fldLink: [{ id: 'recB', name: 'Harbour' }] }, { fldLink: [{ id: 'recC', name: 'Tower' }] }],
    ['a lookup', { fieldId: 'fldTowns', operator: 'contains', value: 'Ulm' }, { fldTowns: [{ linkedRecordId: 'recB', value: 'Ulm' }] }, { fldTowns: [{ linkedRecordId: 'recB', value: 'Bonn' }] }],
    ['a day', { fieldId: 'fldDue', operator: 'is', value: { mode: 'today', timeZone: 'Europe/Berlin' } }, { fldDue: '2026-05-20' }, { fldDue: '2026-05-21' }],
  ])('goes by %s', (_what, condition, yes, no) => {
    expect(hides(all(condition), yes)).toEqual([]);
    expect(hides(all(condition), no)).toEqual(['fldNote']);
  });
  it('needs all of them or one of them', () => {
    const two = [{ fieldId: 'fldName', operator: 'is', value: 'Roof' }, { fieldId: 'fldPrice', operator: 'isEmpty' }];
    expect(hides(all(...two), { fldName: 'Roof', fldPrice: 1 })).toEqual(['fldNote']);
    expect(hides({ ...all(...two), match: 'any' }, { fldName: 'Roof', fldPrice: 1 })).toEqual([]);
  });
  it('without one is always there', () => {
    expect(hiddenFields({ base, table } as never, [{ fieldId: 'fldNote', hidden: false }] as never, { id: 'recA', createdAt: '', fields: {} } as never, null, NOW).size).toBe(0);
  });
});
describe('a condition that only the server can decide', () => {
  const [kept, unknown] = [all(), all({ fieldId: 'fldGone', operator: 'isEmpty' })];
  it('is one without anything in it, or with a field that isn\'t here', () => {
    expect([kept, unknown, all({ fieldId: 'fldName', operator: 'isEmpty' })].map((one) => isElsewhere(one, table as never))).toEqual([true, true, false]);
  });
  it('in a base hides the field until the answer is there, and then goes by it', () => {
    for (const showIf of [kept, unknown]) expect([null, [], ['fldNote']].map((decided) => hides(showIf, {}, {}, decided))).toEqual([['fldNote'], [], ['fldNote']]);
  });
  it('on a page goes by what the record brings along', () => {
    expect([hides(kept, {}, { hides: [] }, null), hides(kept, {}, { hides: ['fldNote'] }, null)]).toEqual([[], ['fldNote']]);
  });
});
describe('typedValue', () => {
  const [name, price, , , link, , due] = fields as [FieldDescription, FieldDescription, FieldDescription, FieldDescription, FieldDescription, FieldDescription, FieldDescription];
  it('is what is being written, as far as it is a value already', () => {
    expect([typedValue(name, base, 'Ro'), typedValue(name, base, ''), typedValue(price, base, '12'), typedValue(price, base, '')]).toEqual(['Ro', null, 12, null]);
    expect([typedValue(price, base, 'abc'), typedValue(link, base, 'Har'), typedValue(due, base, '2026')]).toEqual([undefined, undefined, undefined]);
  });
});
