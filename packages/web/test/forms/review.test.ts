import { describe, expect, it } from 'vitest';
import type { BaseDescription, FormField, TableDescription } from '@sharetable/shared';
import { byLink, newQuestion, problemOf } from '../../src/forms/build/questions.ts';
import { Filling } from '../../src/forms/fill/Filling.ts';
import { firstAnswer, readAnswer } from '../../src/forms/fill/answers.ts';
import { filledFrom } from '../../src/forms/fill/prefill.ts';
import type { FormWay } from '../../src/forms/fill/way.ts';
import { formOf, options, question } from './questions.ts';

/** What an independent review of the form screens found. */
const zone = 'Europe/Berlin';
const nobody = { search: () => Promise.reject(new Error('not asked for')), people: () => Promise.reject(new Error('not asked for')) };
const way: FormWay = { ...nobody, read: () => Promise.reject(new Error('not asked for')), send: () => Promise.resolve({ recordId: null }), upload: (_, { name, size }) => Promise.resolve({ id: 'attA', filename: name, size }) };

describe('filling in', () => {
  it('files at a question that is gone again take no room', () => {
    const [gate, first, second] = [question('checkbox'), question('attachment'), question('attachment')];
    first.showIf = { match: 'all', items: [{ fieldId: gate.fieldId, operator: 'is', value: true }] };
    const filling = new Filling(formOf([gate, first, second], { files: { mostBytes: 1000, most: 1 } }), way);
    const names = (id: string): string[] => { const answer = filling.state.get().answers.get(id); return answer?.as === 'files' ? answer.files.map(({ name }) => name) : []; };
    filling.write(gate.fieldId, { as: 'tick', isOn: true });
    filling.addFiles(first.fieldId, [new File(['a'], 'a.txt')]);
    filling.addFiles(second.fieldId, [new File(['b'], 'b.txt')]);
    expect(names(second.fieldId)).toEqual([]);
    filling.write(gate.fieldId, { as: 'tick', isOn: false });
    filling.addFiles(second.fieldId, [new File(['b'], 'b.txt')]);
    expect(names(second.fieldId)).toEqual(['b.txt']);
  });
  it('a suggested time that comes twice that night stays the one it was', async () => {
    for (const moment of ['2026-10-25T00:30:00.000Z', '2026-10-25T01:30:00.000Z']) {
      const asked = question('dateTime', { defaultValue: moment });
      const answer = firstAnswer(asked, zone);
      expect(answer).toMatchObject({ day: '2026-10-25', time: '02:30' });
      expect(readAnswer(asked, answer, zone)).toEqual({ cell: moment });
      // Once somebody writes, only what they wrote counts.
      expect(readAnswer(asked, { as: 'day', day: '2026-10-25', time: '03:30', isHalf: false }, zone)).toEqual({ cell: '2026-10-25T02:30:00.000Z' });
    }
  });
  it('the same choice twice in an address is one choice', async () => {
    expect(await filledFrom(question('multiSelect'), ['red, red', 'red'], zone, nobody)).toEqual({ answer: { as: 'chosen', chosen: [{ id: options.red, name: 'Red' }] } });
  });
});

describe('building', () => {
  const field = (id: string, type: string, more: object = {}) => ({ id, tableId: 'tblA', name: id.slice(3), type, options: more, access: 'editable' });
  const table = { id: 'tblA', name: 'A', primaryFieldId: 'fldName', fields: [field('fldName', 'text'), field('fldState', 'singleSelect', { options: [{ id: 'optNew', name: 'New', color: 'red' }] }), field('fldLead', 'singleUser')] } as unknown as TableDescription;
  const base = { tables: [table] } as unknown as BaseDescription;
  const ask = (id: string, more: Partial<FormField> = {}): FormField => ({ ...newQuestion(id as `fld${string}`), ...more });
  it('says that a value that is always written has lost its option', () => {
    const problem = (more: Partial<FormField>) => { const one = ask('fldState', more); return problemOf([one], one, table, base); };
    expect(problem({ asked: false, defaultValue: 'optOld' })).toContain('was deleted');
    for (const fine of [{ asked: false, defaultValue: 'optNew' }, { asked: false }, { defaultValue: 'optOld' }]) expect(problem(fine)).toBeNull();
  });
  it('a question with a condition does not keep the form from having a link, because it may never be asked', () => {
    const lead = (more: Partial<FormField>) => byLink({ fields: [ask('fldState'), ask('fldLead', { required: true, ...more })], mayPrefill: false }, table, base).missing;
    expect(lead({})).toEqual(['Lead']);
    expect(lead({ showIf: { match: 'all', items: [{ fieldId: 'fldState', operator: 'isEmpty' }] } })).toEqual([]);
  });
});
