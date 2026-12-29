import { describe, expect, it } from 'vitest';
import type { BaseDescription, FieldDescription, FormField, TableDescription } from '@toastable/shared';
import { ALL_RECORDS, besideFields, byLink, choiceOf, movedQuestion, needsChoice, newForm, newQuestion, problemOf, tableBefore, waitingFor, whyNotAsked } from '../../src/forms/build/questions.ts';

const field = (name: string, type = 'text', options: object = {}, access = 'editable') => ({ id: `fld${name}`, tableId: 'tblA', name, type, options, access }) as unknown as FieldDescription;
const table = { id: 'tblA', name: 'A', primaryFieldId: 'fldName', fields: [field('Name'), field('State', 'singleSelect', { options: [{ id: 'opt1', name: 'Open' }] }), field('Client', 'link', { tableId: 'tblB', single: true }),
  field('Lead', 'singleUser'), field('Sum', 'formula'), field('Secret', 'number', {}, 'readOnly'), field('Kind', 'multiSelect', { options: [] }), field('Made', 'createdTime')] } as unknown as TableDescription;
const base = { tables: [table, { id: 'tblB', name: 'Clients', primaryFieldId: 'fldCompany', fields: [field('Company'), field('City'), field('Boss', 'singleUser'), field('Kept', 'attachment')] }] } as unknown as BaseDescription;
const on = (...ids: string[]) => ({ match: 'all', items: ids.map((id) => ({ fieldId: `fld${id}`, operator: 'isNotEmpty' })) }) as unknown as FormField['showIf'];
const ask = (id: string, more: Partial<FormField> = {}): FormField => ({ ...newQuestion(`fld${id}`), ...more });
const idsOf = (moved: ReturnType<typeof movedQuestion>) => ('fields' in moved ? moved.fields.map(({ fieldId }) => fieldId.slice(3)).join(' ') : moved.inTheWay);

describe('which fields can be asked', () => {
  it('says why one can\'t', () => {
    expect(table.fields.map((one) => whyNotAsked(one))).toEqual([null, null, null, null, 'It is calculated from other fields.', 'You can\'t change this field.', null, 'The app fills it in by itself.']);
  });
  it('begins with all that can, in the order of the table', () => { expect(newForm(table).fields.map(({ fieldId }) => fieldId)).toEqual(['fldName', 'fldState', 'fldClient', 'fldLead', 'fldKind']); });
});
describe('the order of questions', () => {
  const fields = [ask('Name'), ask('State'), ask('Client', { showIf: on('State') }), ask('Lead')];
  it('changes', () => {
    expect(idsOf(movedQuestion(fields, 'fldLead', 'fldName'))).toBe('Lead Name State Client');
    expect(idsOf(movedQuestion(fields, 'fldName', null))).toBe('State Client Lead Name');
    expect(idsOf(movedQuestion(fields, 'fldName', 'fldGone'))).toBe('Name State Client Lead');
  });
  it('keeps a condition behind what it looks at, whichever of the two is moved', () => {
    const inTheWay = { condition: 'fldClient', needs: 'fldState' };
    expect([idsOf(movedQuestion(fields, 'fldClient', 'fldState')), idsOf(movedQuestion(fields, 'fldState', 'fldLead'))]).toEqual([inTheWay, inTheWay]);
  });
  it('is not stopped by a condition on a question that is gone', () => {
    // It has to be possible to tidy up, and the question itself says what is wrong.
    expect(idsOf(movedQuestion([ask('Name'), ask('State'), ask('Lead', { showIf: on('Gone') })], 'fldName', null))).toBe('State Lead Name');
  });
  it('gives a condition only what comes before it', () => {
    expect(tableBefore(table, fields, 'fldClient').fields.map(({ name }) => name)).toEqual(['Name', 'State']);
    expect(tableBefore(table, fields, 'fldName').fields).toEqual([]);
  });
  it('knows who waits for a question', () => { expect([waitingFor(fields, 'fldState').length, waitingFor(fields, 'fldName').length]).toEqual([1, 0]); });
});
describe('what is wrong with a question', () => {
  const problem = (...fields: FormField[]) => problemOf(fields, fields.at(-1) as FormField, table, base);
  it('is said', () => {
    expect(problem(ask('State'), ask('Client', { showIf: on('State'), linkChoices: on('City') }))).toBeNull();
    expect(problem(ask('Gone'))).toBe('This field was deleted.');
    expect(problem(ask('Name'), ask('Client', { showIf: on('State') }))).toContain('condition');
    expect(problem(ask('Client', { linkChoices: on('Name') }))).toContain('filter');
    expect(problem(ask('Kind'))).toContain('no options');
    expect(problem(ask('Secret'))).toBe('You can\'t change this field.');
    expect(problem(ask('Secret', { asked: false, defaultValue: 1 }))).toBeNull();
  });
});
describe('which records may be chosen', () => {
  const link = table.fields.find(({ name }) => name === 'Client');
  it('is open, all or some', () => {
    expect([ask('Client'), ask('Client', { linkChoices: ALL_RECORDS }), ask('Client', { linkChoices: on('City') })].map((one) => [choiceOf(one), needsChoice(one, link)])).toEqual([['none', true], ['all', false], ['some', false]]);
    expect([needsChoice(ask('Name'), table.fields[0]), needsChoice(ask('Client', { asked: false }), link)]).toEqual([false, false]);
  });
  it('offers to show only what says something by itself, and says when it is gone', () => {
    const clients = base.tables[1] as TableDescription;
    expect(besideFields(clients).map(({ name }) => name)).toEqual(['City']);
    const problem = (linkShows: string) => { const one = ask('Client', { linkChoices: ALL_RECORDS, linkShows: linkShows as FormField['fieldId'] }); return problemOf([one], one, table, base); };
    expect([problem('fldCity'), problem('fldGone')]).toEqual([null, 'The field that it shows beside the names is gone. Choose another one.']);
  });
});
describe('what a link shows and leaves out', () => {
  const fields = [ask('Name', { label: 'Your name' }), ask('Client', { label: 'Company', linkChoices: on('City'), required: true }), ask('Lead', { required: true }), ask('State', { asked: false, defaultValue: 'opt1' })];
  it('names linked records, people and names of fields', () => {
    expect(byLink({ fields, mayPrefill: false }, table, base)).toEqual({ records: [{ name: 'Company', table: 'Clients' }], renamed: [], leftOut: ['Lead'], missing: ['Lead'] });
    expect(byLink({ fields, mayPrefill: true }, table, base).renamed).toEqual(['Name', 'Client']);
  });
  it('asks for a link once all records may be chosen, and names what stands beside the names', () => {
    expect(byLink({ fields: [ask('Client', { linkChoices: ALL_RECORDS, linkShows: 'fldCity' })], mayPrefill: false }, table, base))
      .toEqual({ records: [{ name: 'Client', table: 'Clients', beside: 'City' }], renamed: [], leftOut: [], missing: [] });
  });
  it('leaves out a link without a filter', () => { expect(byLink({ fields: [ask('Client')], mayPrefill: true }, table, base)).toEqual({ records: [], renamed: [], leftOut: ['Client'], missing: [] }); });
});
