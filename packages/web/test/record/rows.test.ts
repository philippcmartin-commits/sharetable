import { describe, expect, it } from 'vitest';
import { inRows } from '../../src/record/rows.ts';

const all = (ids: string) => [...ids].map((id) => ({ id }));
const said = (ids: string, rows?: string[][]): string => inRows(all(ids), rows).map((row) => row.map(({ id }) => id).join('')).join(' ');

describe('the fields of an open record in rows', () => {
  it('stand below each other where nobody arranged them', () => { expect(said('abc')).toBe('a b c'); });
  it('stand as they were put, and what was put nowhere follows in its order', () => { expect(said('abcde', [['d', 'b'], ['a']])).toBe('db a c e'); });
  it('close up over a field that isn\'t there, also where it was alone in its row', () => { expect(said('ace', [['a', 'b'], ['d'], ['e', 'c']])).toBe('a ec'); });
  it('show no field twice', () => { expect(said('ab', [['a', 'a'], ['b', 'a']])).toBe('a b'); });
});
