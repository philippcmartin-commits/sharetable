import { describe, expect, it } from 'vitest';
import { flatDetails } from '../../src/admin/details.ts';

describe('audit details as label and value', () => {
  it('opens one level of objects and leaves lists whole', () => {
    expect(flatDetails({ name: 'Ada', from: { email: 'a@b.c' }, ids: ['x', 'y'] })).toEqual([
      ['name', 'Ada'], ['from email', 'a@b.c'], ['ids', 'x, y'],
    ]);
  });
  it('leaves out objects deeper than one level instead of showing raw JSON', () => {
    expect(flatDetails({ a: { b: { c: 1 } }, d: 2 })).toEqual([['d', '2']]);
  });
  it('leaves out null and nothing else', () => {
    expect(flatDetails({ gone: null, kept: false })).toEqual([['kept', 'false']]);
  });
});
