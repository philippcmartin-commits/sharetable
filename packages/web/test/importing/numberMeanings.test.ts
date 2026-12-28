import { expect, it } from 'vitest';
import { numberMeanings } from '../../src/importing/numberMeanings.ts';

it.each([
  ['52.520', '.', 'Between 52 and 53', '52 thousand and 520'], ['1,234', ',', 'Between 1 and 2', '1 thousand and 234'], ['2.000', '.', 'Exactly 2', '2 thousand'], ['1.020', '.', 'Between 1 and 2', '1 thousand and 20'],
  ['-5.250', '.', 'Between minus 5 and minus 6', 'Minus 5 thousand and 250'], ['€ 5,250', ',', 'Between 5 and 6', '5 thousand and 250'],
])('%s, with %s before decimals, is %j or else %j', (value, sign, small, large) => {
  const [one, other] = numberMeanings(value);
  expect([one?.decimal, one?.title, other?.title]).toEqual([sign, small, large]);
  expect(other?.decimal).toBe(sign === ',' ? '.' : ',');
});
