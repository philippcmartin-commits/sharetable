import { describe, expect, it } from 'vitest';
import type { BaseDescription, FieldDescription, TableDescription } from '@sharetable/shared';
import { draftOf, isSameContent, problemIn, requestOf, withType } from '../../src/structure/field/fieldDraft.ts';
import type { FieldDraft } from '../../src/structure/field/fieldDraft.ts';
import { offeredTypes, searchTypes, TYPE_GROUPS } from '../../src/structure/field/typeGroups.ts';
import { FIELD_NAMES } from '../../src/fields/fieldTypes.ts';

const field = (id: string, name: string, type: string, options: object = {}) => ({ id, tableId: 'tblA', name, description: '', type, options }) as unknown as FieldDescription;
const price = field('fldPrice', 'Price', 'currency', { precision: 3, symbol: 'CHF' });
const state = field('fldState', 'State', 'singleSelect', { options: [{ id: 'selA', name: 'New', color: 'blue' }] });
const toB = field('fldLink', 'Parts', 'link', { tableId: 'tblB', single: false, reverseFieldId: 'fldBack' });
const table = { id: 'tblA', name: 'A', primaryFieldId: 'fldName', fields: [field('fldName', 'Name', 'text'), price, state, toB] } as unknown as TableDescription;
const other = { id: 'tblB', name: 'B', primaryFieldId: 'fldPart', fields: [field('fldPart', 'Part', 'text')] } as unknown as TableDescription;
const around = { base: { timeZone: 'Europe/Berlin', tables: [table, other] } as unknown as BaseDescription, table };
const draft = (more: object) => ({ name: 'X', description: '', ...more }) as FieldDraft;

describe('a field while it is written', () => {
  it('keeps what both types know, and forgets the rest', () => {
    expect(withType(draftOf(price), 'number', price, around).options).toEqual({ precision: 3, allowNegative: true });
    expect(withType(draftOf(state), 'multiSelect', state, around).options).toEqual(state.options);
    expect(withType(draftOf(price), 'rating', price, around).options).toEqual({ max: 5 });
  });
  it('has its own settings again when it gets its own type back', () => {
    const away = withType(draftOf(price), 'checkbox', price, around);
    expect(withType(away, 'currency', price, around)).toEqual(draftOf(price));
  });
  it('begins with the first link and what names the records there', () => {
    expect(withType(draft({ type: 'text', options: {} }), 'lookup', null, around).options).toEqual({ linkFieldId: 'fldLink', targetFieldId: 'fldPart', filter: null });
  });
  it('says what is missing before the server has to', () => {
    expect(problemIn(draft({ name: ' ', type: 'text', options: {} }))?.at).toBe('name');
    expect(problemIn(draft({ type: 'link', options: { tableId: null, single: false, withReverse: true } }))?.message).toContain('table');
    expect(problemIn(draft({ type: 'lookup', options: { linkFieldId: 'fldLink', targetFieldId: null, filter: null } }))?.message).toContain('linked table');
    expect(problemIn(draft({ type: 'modifiedBy', options: { watchedFieldIds: [] } }))?.at).toBe('options');
    expect(problemIn(draft({ type: 'text', options: {} }))).toBeNull();
  });
  it('sends a link the way the server takes it', () => {
    expect(requestOf(draftOf(toB)).options).toEqual({ tableId: 'tblB', single: false, withReverse: true });
  });
  it('knows whether values are touched', () => {
    expect(isSameContent({ ...draftOf(price), name: 'Cost' }, price)).toBe(true);
    expect(isSameContent({ ...draftOf(price), options: { precision: 2, symbol: 'CHF' } } as FieldDraft, price)).toBe(false);
    expect(isSameContent(withType(draftOf(price), 'text', price, around), price)).toBe(false);
  });
});
describe('the list of types', () => {
  it('has every type once', () => {
    const listed = TYPE_GROUPS.flatMap(([, types]) => types.map(([type]) => type));
    expect(listed.toSorted()).toEqual(Object.keys(FIELD_NAMES).toSorted());
  });
  it('leaves out what a field can not become', () => {
    expect(offeredTypes(field('fldName', 'Name', 'text'), table).may('checkbox')).toBe(false);
    expect(offeredTypes(price, table).may('attachment')).toBe(false);
    expect(offeredTypes(field('fldFile', 'File', 'attachment'), table).may('text')).toBe(false);
    expect(offeredTypes(null, table).may('attachment')).toBe(true);
  });
  it('is searched by name and by explanation', () => {
    expect(searchTypes('money', () => true).flatMap(({ types }) => types.map(({ type }) => type))).toEqual(['currency']);
    // Phone and several choices only have the word in their line.
    expect(searchTypes('number', () => true).flatMap(({ types }) => types.map(({ type }) => type))).toEqual(['number', 'autonumber', 'phone', 'multiSelect']);
    expect(searchTypes('', (type) => type === 'text')).toEqual([{ group: 'Text', types: [{ type: 'text', line: expect.any(String) }] }]);
  });
});
