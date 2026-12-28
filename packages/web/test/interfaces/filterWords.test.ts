import { expect, it } from 'vitest';
import type { BaseDescription, Condition, FieldDescription } from '@sharetable/shared';
import { filterWords } from '../../src/interfaces/filterWords.ts';

const base = { id: 'appA', tables: [] } as unknown as BaseDescription;
const field = (type: string, options: object = {}) => ({ id: 'fldA', tableId: 'tblA', name: 'A', type, options }) as unknown as FieldDescription;
const states = field('singleSelect', { options: ['One', 'Two', 'Three'].map((name) => ({ id: `sel${name}`, name })) });
const words = (operator: string, value: unknown, of: FieldDescription) => filterWords({ operator, value } as Condition, of, base);

it('names chosen options, and counts them when there are many', () => {
  expect(words('isAnyOf', ['selOne', 'selTwo'], states)).toBe('One, Two');
  expect(words('isAnyOf', ['selOne', 'selTwo', 'selThree'], states)).toBe('3 options');
  expect(words('isAnyOf', ['selGone'], states)).toBe('a deleted option');
  expect(words('isNoneOf', ['selOne'], states)).toMatch(/^\S.* One$/);
});
it('says the rest in a few words', () => {
  expect(words('is', true, field('checkbox'))).toBe('checked');
  expect(words('is', false, field('checkbox'))).toBe('not checked');
  expect(words('contains', 'tea', field('text'))).toBe('contains tea');
  expect(words('isEmpty', undefined, field('text'))).toBe('is empty');
});
