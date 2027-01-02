import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { migrations } from '../../src/db/migrations/index.ts';

/** One line for each version that brought steps: the last of them, and the sum of all up to there. A new version adds a line, and no line is ever changed. */
const RELEASED: readonly { version: string; until: number; sum: string }[] = [
  { version: '0.1.0', until: 10, sum: '778c7582313d53c0d0e7df8cb6b2281c6de924969c1149250b0e07c492a28ad2' },
  { version: '0.2.0', until: 20, sum: '00d817227b8ef333c75ca504f16e69090a786d3414b5f8adda1f789ed74b7b66' },
  { version: '0.3.0', until: 22, sum: '6e1137ab3efcd222670848ba55701d49bebaa0adfa7cf8e503250e5dc142bc8d' },
  { version: '0.6.0', until: 25, sum: '13a157d5835879226d1987c925b97517d32c8f9c1b336165a0f289dc6d1f62f3' },
  { version: '0.9.0', until: 26, sum: 'e3a2165094faa581f55b8c76d7317b30a4a24aae45c4528f363ce18f093160ed' },
];

it.each(RELEASED)('the steps of the database up to version $version are what people have run', ({ until, sum }) => {
  const steps = migrations.filter(({ version }) => version <= until);
  expect(steps.map(({ version }) => version)).toEqual(Array.from({ length: until }, (_, index) => index + 1));
  expect(createHash('sha256').update(steps.map(({ sql }) => sql.replaceAll('\r\n', '\n')).join('\n')).digest('hex')).toBe(sum);
});
