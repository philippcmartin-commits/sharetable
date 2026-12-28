import { describe, expect, it } from 'vitest';
import type { SelectOption } from '@sharetable/shared';
import { movedOption, newOptionId, nextHue, optionProblem, optionsFromLines } from '../../src/structure/settings/optionList.ts';

const options = (...names: string[]): SelectOption[] => names.map((name, index) => ({ id: `sel${index}`, name, color: 'blue' }));
const namesOf = (all: readonly SelectOption[]): string[] => all.map(({ name }) => name);

describe('options of a field', () => {
  it('get IDs like all others', () => {
    const ids = Array.from({ length: 200 }, newOptionId);
    expect(ids.every((id) => /^sel[A-Za-z0-9]{14}$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(200);
  });
  it('have another colour than the one before, and begin again after the last', () => {
    expect(nextHue(0)).not.toBe(nextHue(1));
    expect(nextHue(10)).toBe(nextHue(0));
  });
  it('come from lines, without empty ones and without names that are there', () => {
    expect(namesOf(optionsFromLines('  Red \r\n\nblue\nGREEN\nred\nTwo\twords', options('Blue')))).toEqual(['Red', 'GREEN', 'Two words']);
    expect(optionsFromLines('x'.repeat(300), [])[0]?.name).toHaveLength(200);
  });
  it('stop at the most a field can have', () => {
    expect(optionsFromLines('a\nb\nc', options(...Array.from({ length: 1998 }, (_, index) => `n${index}`)))).toHaveLength(2);
  });
  it('move to a place, and not past the ends', () => {
    const all = options('a', 'b', 'c', 'd');
    expect(namesOf(movedOption(all, 0, 2))).toEqual(['b', 'c', 'a', 'd']);
    expect(namesOf(movedOption(all, 3, 1))).toEqual(['a', 'd', 'b', 'c']);
    expect(namesOf(movedOption(all, 1, 99))).toEqual(['a', 'c', 'd', 'b']);
    expect(namesOf(movedOption(all, 9, 0))).toEqual(['a', 'b', 'c', 'd']);
  });
  it('need a name of their own', () => {
    expect(optionProblem(options('a', 'b'))).toBeNull();
    expect(optionProblem(options('a', '  '))).toMatchObject({ id: 'sel1', message: expect.stringContaining('no name') });
    expect(optionProblem(options('Done', 'x', 'done '))).toMatchObject({ id: 'sel2', message: expect.stringContaining('"done"') });
  });
});
