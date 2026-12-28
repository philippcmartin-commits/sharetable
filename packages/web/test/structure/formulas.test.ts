import { describe, expect, it } from 'vitest';
import type { FieldDescription } from '@sharetable/shared';
import { inBraces, namesInFormula } from '../../src/structure/field/formulaNames.ts';
import { inserted, insertables, searchInsertables, wordEnd } from '../../src/structure/settings/insertable.ts';

const field = (id: string, name: string, type = 'text') => ({ id, name, type }) as unknown as FieldDescription;

describe('field names in a formula', () => {
  it('are found, but not inside a text', () => {
    expect([...namesInFormula('{Price} * {Amount left} & "{Not this}" & \'{Nor this}\'')]).toEqual(['Price', 'Amount left']);
    expect([...namesInFormula('"a \\" {No}" & {Yes}')]).toEqual(['Yes']);
    expect([...namesInFormula('SUM(1, 2)')]).toEqual([]);
  });
  it('come back the same after they were written', () => {
    for (const name of ['Price', 'a}b', 'back\\slash', '{x}']) expect([...namesInFormula(`1 + ${inBraces(name)}`)]).toEqual([name]);
    expect(inBraces('a}b')).toBe('{a\\}b}');
  });
});
describe('what can be put into a formula', () => {
  const all = insertables([field('fldA', 'Summer price'), field('fldB', 'Go', 'button')]);
  it('are the fields that have a value, then the functions', () => {
    expect(all[0]).toMatchObject({ label: 'Summer price', text: '{Summer price}' });
    expect(all.some(({ label }) => label === 'Go')).toBe(false);
    expect(all.some(({ id }) => id === 'SUM')).toBe(true);
  });
  it('is the word "values" instead of fields in a rollup', () => {
    const forRollup = insertables(null);
    expect(forRollup[0]?.text).toBe('values');
    expect(forRollup.some(({ topic }) => topic === 'Fields')).toBe(false);
    expect(forRollup.some(({ id }) => id === 'RECORD_ID')).toBe(false);
  });
  it('is found by name first', () => {
    const found = searchInsertables(all, ' sum ');
    expect(found.slice(0, 2).map(({ id }) => id)).toEqual(['fldA', 'SUM']);
    expect(searchInsertables(all, 'no such thing')).toEqual([]);
  });
  it('replaces what is selected, and a function takes it between its brackets', () => {
    expect(inserted('1 + x', 4, 5, { text: '{A}', behind: 0 })).toEqual({ formula: '1 + {A}', cursor: 7 });
    expect(inserted('{A} + 1', 0, 3, { text: 'ABS()', behind: 1 })).toEqual({ formula: 'ABS({A}) + 1', cursor: 7 });
    expect(inserted('', 0, 0, { text: 'NOW()', behind: 0 })).toEqual({ formula: 'NOW()', cursor: 5 });
  });
});

describe('the wrong part of a formula', () => {
  it('is the whole field, name or sign that begins there', () => {
    const part = (formula: string, at: number): string => formula.slice(at, wordEnd(formula, at));
    expect([part('1 + {Net price} * 2', 4), part('{a\\}b} + 1', 0), part('1 + SUMM(2)', 4), part('1 + )', 4), part('1 +', 3), part('😀 1', 0)])
      .toEqual(['{Net price}', '{a\\}b}', 'SUMM', ')', '', '😀']);
  });
});
