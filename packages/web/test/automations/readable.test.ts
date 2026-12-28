import { describe, expect, it } from 'vitest';
import type { DraftStep } from '@sharetable/shared';
import { cellOf, nameOfCells, namesIn } from '../../src/automations/readable/cells.ts';
import { linesOf } from '../../src/automations/readable/lines.ts';
import type { Line } from '../../src/automations/readable/lines.ts';
import { cutOf, inputLines, outputLines } from '../../src/automations/readable/stepLines.ts';
import { scopeOf } from '../../src/automations/values/scope.ts';
import { fieldIn } from '../../src/fields/look.ts';
import { PROJECTS, base, draft, find, step, update } from './invented.ts';

const POSTER = 'recPoster000000001';
const BAKERY = 'recBakery000000001';
/** The lines as short text: "Name=text[inside]". */
const read = (lines: readonly Line[]): string[] => lines.map(({ name, text, inside }) => `${name}=${text ?? ''}${inside.length > 0 ? `[${read(inside).join('; ')}]` : ''}`);
const field = (id: string) => { const found = fieldIn(base, id as never); if (!found) throw new Error(id); return found; };

describe('what a step read and gave', () => {
  it('has names instead of IDs, and says what is gone', () => {
    expect(read(linesOf({ tableId: PROJECTS, fields: { fldTitle: 'Poster', fldPaid: false, fldOld: 3 } }, base))).toEqual(['Table=Projects', 'Fields=[Title=Poster; Paid=no; A deleted field=3]']);
    expect(read(linesOf({ tableId: 'tblGone0000000001' }, base))).toEqual(['Table=A table that was deleted or that you can\'t see']);
    expect(read(linesOf({ list: [{ id: 'selOpen', name: 'Open' }, { id: 'selDone', name: 'Done' }], items: [] }, base))).toEqual(['List=Open, Done', 'List=nothing']);
  });
  it('shows a record by its name and its fields, not by its ID and address', () => {
    const lines = linesOf({ id: POSTER, url: '/appOne/x', cells: { fldTitle: 'Poster', fldStatus: { id: 'selOpen', name: 'Open' } }, created: true }, base);
    expect(read(lines)).toEqual(['Record=Poster', 'New=yes', 'Title=Poster', 'Status=Open']);
    expect(lines[0]?.record).toEqual({ tableId: PROJECTS, id: POSTER });
  });
  it('keeps the records of a list so that each can be opened', () => {
    const found = { records: [{ id: POSTER, url: '', cells: { fldTitle: 'Poster' } }, { id: 'recOther0000000001', url: '', cells: { fldBudget: 5 } }] };
    expect(read(linesOf(found, base))).toEqual(['Records=2[1=Poster[Record=Poster; Title=Poster]; 2=Unnamed record[Record=Unnamed record; Budget=5]]']);
  });
  it('finds the name of a lone ID in the rest of the run', () => {
    const names = namesIn([{ records: [{ id: BAKERY, cells: { fldName: 'Bakery' } }] }], base);
    expect(names.get(BAKERY)).toBe('Bakery');
    expect(read(linesOf({ tableId: PROJECTS, recordId: BAKERY, fields: { fldClient: BAKERY } }, base, names))).toEqual(['Table=Projects', 'Record=Bakery', 'Fields=[Client=Bakery]']);
  });
  it('says the fixed words of the settings in English, and which values were added', () => {
    expect(read(linesOf({ list: 3, by: [{ path: ['cells', 'fldBudget'], direction: 'desc' }], whenExists: 'keep', fields: { fldTitle: { add: 'x' } } }, base)))
      .toEqual(['List=3', 'By=1[1=[What=Budget; Order=going down]]', 'If it is there=leave it as it is', 'Fields=[Title, added=x]']);
  });
  it('takes any key and any depth that a script can give', () => {
    const given = linesOf(JSON.parse('{"__proto__":"a","constructor":"b","direction":"toString"}'), base);
    expect(given.map(({ name, text }) => [name, text])).toEqual([['__proto__', 'a'], ['constructor', 'b'], ['Order', 'toString']]);
    const deep = JSON.parse(`${'['.repeat(4000)}${']'.repeat(4000)}`) as unknown;
    expect(linesOf({ fldTitle: deep }, base)).toHaveLength(1);
  });
  it('stops at a hundred lines and says how many are left', () => {
    const lines = linesOf(Array.from({ length: 130 }, (_, index) => ({ at: index })), base);
    expect(lines).toHaveLength(101);
    expect(lines.at(-1)?.text).toBe('and 30 more');
  });
});
describe('a value as a cell', () => {
  it('is drawn only if a cell could have it', () => {
    expect(cellOf(field('fldPaid'), 'perhaps', base)).toBeUndefined();
    expect(cellOf(field('fldPaid'), true, base)).toBe(true);
    expect(cellOf(field('fldTitle'), { some: 'thing' }, base)).toBeUndefined();
    expect(cellOf(field('fldTitle'), null, base)).toBeNull();
    expect(cellOf(field('fldStatus'), 'selDone', base)).toMatchObject({ name: 'Done' });
  });
  it('never loads a file from another server', () => {
    const file = { id: 'att1', filename: 'plan.png', type: 'image/png', size: 1 };
    expect(cellOf(field('fldTitle'), { ...file, url: 'https://elsewhere.example/plan.png' }, base)).toBe('plan.png');
    expect(cellOf(field('fldTitle'), { ...file, url: '//elsewhere.example/api/v1/bases/plan.png' }, base)).toBe('plan.png');
    expect(cellOf(field('fldTitle'), { ...file, url: '/api/v1/bases/appOne/files/att1' }, base)).toMatchObject({ filename: 'plan.png' });
  });
  it('names a record of a table that can\'t be seen without inventing a name', () => {
    expect(nameOfCells({ fldHidden: 'secret' }, base)).toBe('A record');
    expect(nameOfCells({ fldBudget: 5 }, base)).toBe('Unnamed record');
  });
});
describe('conditions of a run', () => {
  const start = (...path: string[]) => ({ k: 'ref', from: 'trigger', path });
  const decide = { id: 'stpA', type: 'conditional', branches: [
    { name: 'Finished', when: { match: 'all', items: [{ left: start('cells', 'fldStatus'), operator: 'is', value: null }] }, steps: [] }, { name: '', when: null, steps: [] },
  ] } as unknown as DraftStep;
  const scope = scopeOf(draft(decide, find('stpB'), update('stpC')), step('stpA'), base);
  const checked = (holds: boolean) => ({ name: 'Finished', when: { match: 'all', holds, items: [{ left: { id: 'selOpen', name: 'Open' }, operator: 'is', value: 'Done', holds }] } });
  it('says what was asked, whether it was true, and what the value was', () => {
    const lines = inputLines(decide, { branches: [checked(false), { name: '', when: null }] }, scope);
    expect(lines.map(({ name, text }) => [name, text])).toEqual([['Finished', 'not true'], ['Otherwise', 'always, if nothing above is true']]);
    expect(lines[0]?.inside[0]?.text).toBe('is Done: not true. It was Open.');
    expect(lines[0]?.inside[0]?.name).toContain('Status');
  });
  it('names the case that was taken', () => {
    expect(read(outputLines(decide, { branch: 0 }, scope))).toEqual(['Case=Finished']);
    expect(read(outputLines(decide, { branch: 1 }, scope))).toEqual(['Case=Otherwise']);
    expect(read(outputLines(decide, { branch: null }, scope))).toEqual(['Case=none, so nothing was done']);
  });
  it('shows with which conditions records were looked for, and doesn\'t round numbers', () => {
    const filter = { match: 'any', items: [{ fieldId: 'fldBudget', operator: 'gt', value: 3.6 }, { fieldId: 'fldDue', operator: 'lt', value: { mode: 'daysAgo', days: 5 } }] };
    const [line] = linesOf({ filter }, base);
    expect(line?.name).toBe('Conditions');
    expect(line?.inside[0]?.name).toBe('One of these');
    expect(line?.inside[0]?.inside[0]?.text).toMatch(/3[.,]6$/);
    expect(line?.inside[0]?.inside[1]?.text).toMatch(/5 days ago$/);
    expect(read(linesOf({ filter: { match: 'all', items: [] } }, base))).toEqual(['Conditions=none, so every record']);
  });
  it('falls back to plain lines when the server has shortened it', () => {
    expect(cutOf({ cut: true, length: 20000, start: '{"a' })).toMatchObject({ length: 20000 });
    expect(cutOf({ cut: true })).toBeNull();
    expect(() => inputLines(decide, { cut: true, length: 20000, start: '{"bran' }, scope)).not.toThrow();
  });
});
