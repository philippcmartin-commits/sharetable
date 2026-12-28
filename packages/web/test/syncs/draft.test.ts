import type { FieldDescription, Id, SyncOffer, SyncView, TableDescription } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { canAddOptions, changesFrom, draftOf, namingField, newDraft, offeredFields, problemAt, wishFrom, withChosen, withGoingBack, withWays } from '../../src/syncs/making/draft.ts';

const id = (name: string): Id<'field'> => `fld${name}`;
const field = (name: string, type: FieldDescription['type']) => ({ id: id(name), name, type }) as FieldDescription;
const table = { primaryFieldId: id('Name'), fields: [field('Name', 'text'), field('State', 'singleSelect'), field('Total', 'formula'), field('Salary', 'number'), field('Go', 'button'), field('Hidden', 'text')] } as TableDescription;
const offer: SyncOffer = { isLimited: false, missing: [], missingFor: { mayCreate: [], mayDelete: [], mayAddOptions: [] }, fields: [
  { fieldId: id('Name'), how: 'same', type: 'text', mayGoBack: true, missing: [], isLimited: false }, { fieldId: id('State'), how: 'same', type: 'singleSelect', mayGoBack: true, missing: [], isLimited: false },
  { fieldId: id('Total'), how: 'value', type: 'number', mayGoBack: false, missing: [], isLimited: false }, { fieldId: id('Salary'), how: 'same', type: 'number', mayGoBack: true, missing: ['sourceEdit'], isLimited: false },
  { fieldId: id('Go'), how: null, type: null, mayGoBack: false, missing: [], isLimited: false },
] };
const fields = offeredFields(table, offer);
const at = (name: string) => fields.find((one) => one.name === name)!;
const chosen = (...names: string[]) => names.reduce((draft, name) => withChosen(draft, at(name), true), newDraft(fields, table.primaryFieldId));
const sync = (more: Partial<SyncView>): SyncView => ({ fields: [{ sourceFieldId: id('Name'), fieldId: id('Copy'), how: 'same', goesBack: true }], conditions: null, mayCreate: false, mayDelete: false, mayAddOptions: false, missing: [], ...more }) as SyncView;

describe('choosing the fields', () => {
  it('begins with the field that names the records and nothing else', () => {
    expect([...newDraft(fields, table.primaryFieldId).chosen]).toEqual([id('Name')]);
    expect(fields.map(({ name, mayTake }) => [name, mayTake])).toEqual([['Name', true], ['State', true], ['Total', true], ['Salary', true], ['Go', false]]);
  });
  it('needs one that can name the records, and prefers the one that does it in the source', () => {
    const without = withChosen(chosen('State'), at('Name'), false);
    expect(namingField(fields, chosen('Total').chosen, table.primaryFieldId)?.name).toBe('Name');
    expect(problemAt('fields', chosen('State'), fields, table.primaryFieldId)).toBeNull();
    expect(problemAt('fields', withChosen(without, at('State'), false), fields, table.primaryFieldId)).toBe('Choose at least one field.');
  });
});
describe('the ways', () => {
  it('lets everything go back at first that can and may, and nothing while it is one way', () => {
    const both = withWays(chosen('State', 'Total', 'Salary'), fields, true);
    expect([...both.goingBack]).toEqual([id('Name'), id('State')]);
    expect(wishFrom({ ...both, mayCreate: true, mayDelete: true, mayAddOptions: true }, fields)).toMatchObject({ mayCreate: true, mayDelete: true, mayAddOptions: true });
    const one = wishFrom({ ...both, isBothWays: false, mayCreate: true, mayDelete: true, mayAddOptions: true }, fields);
    expect(one).toMatchObject({ mayCreate: false, mayDelete: false, mayAddOptions: false });
    expect(one.fields.map(({ goesBack }) => goesBack)).toEqual([false, false, false, false]);
  });
  it('keeps what was taken back by hand', () => {
    const both = withGoingBack(withWays(chosen('State'), fields, true), id('State'), false);
    expect([...withWays(withWays(both, fields, false), fields, true).goingBack]).toEqual([id('Name')]);
    expect(canAddOptions(both, fields)).toBe(false);
  });
  it('asks for something that goes back', () => {
    const nothing = withGoingBack(withWays(chosen(), fields, true), id('Name'), false);
    expect(problemAt('ways', nothing, fields, table.primaryFieldId)).toMatch(/Choose what goes back/);
    expect(problemAt('ways', { ...nothing, mayCreate: true }, fields, table.primaryFieldId)).toBeNull();
  });
});
describe('the records', () => {
  it('"some" without a condition never becomes "all"', () => {
    expect(problemAt('records', { ...chosen(), which: 'some' }, fields, table.primaryFieldId)).toMatch(/Add a condition/);
  });
  it('conditions that can\'t be shown have to be chosen anew, and are always sent then', () => {
    const before = draftOf(sync({ hasHiddenConditions: true }));
    expect(problemAt('records', before, fields, table.primaryFieldId)).toBe('Choose which records come along.');
    expect(changesFrom(before, { ...before, which: 'all' }, fields)).toEqual({ conditions: null });
  });
});
describe('changing one', () => {
  it('sends only what differs, and the fields always completely', () => {
    const before = draftOf(sync({ mayCreate: true }));
    expect(changesFrom(before, before, fields)).toBeNull();
    expect(changesFrom(before, { ...before, mayDelete: true }, fields)).toEqual({ mayDelete: true });
    expect(changesFrom(before, withChosen(before, at('State'), true), fields)).toEqual({ fields: [{ fieldId: id('Name'), goesBack: true }, { fieldId: id('State'), goesBack: true }] });
    expect(changesFrom(before, { ...before, isBothWays: false }, fields)).toEqual({ fields: [{ fieldId: id('Name'), goesBack: false }], mayCreate: false });
  });
  it('lets go of a field that is gone for everybody', () => {
    expect([...draftOf(sync({ fields: [{ sourceFieldId: null, fieldId: id('Copy'), how: 'same', goesBack: false }] })).chosen]).toEqual([]);
  });
});
