import { expect, it } from 'vitest';
import { cutShort, uniqueColumnNames } from '../src/index.ts';

it('cuts before an emoji that does not fit any more, and leaves whole ones', () => {
  expect([cutShort('ab🚀c', 3), cutShort('ab🚀c', 4), cutShort('ab', 9), cutShort('', 3)]).toEqual(['ab', 'ab🚀', 'ab', '']);
});
it('gives columns with long names no half signs', () => {
  const long = `${'a'.repeat(243)}🚀${'b'.repeat(10)}`;
  expect(uniqueColumnNames([long, long], 2)).toEqual([long, `${'a'.repeat(243)} (2)`]);
});
