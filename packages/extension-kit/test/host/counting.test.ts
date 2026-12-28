import { expect, test } from 'vitest';
import { FRAME_LIMITS } from '@sharetable/shared';
import { counterOf } from '../../src/host/counting.ts';

test('messages, letters and opened records each have a limit, and begin again with the next window', () => {
  let at = 0;
  const count = counterOf(() => at);
  for (let turn = 0; turn < FRAME_LIMITS.messages; turn += 1) expect(count.hears(1)).toBe(true);
  expect(count.hears(1)).toBe(false);
  for (let turn = 0; turn < FRAME_LIMITS.opens; turn += 1) expect(count.opens()).toBe(true);
  expect(count.opens()).toBe(false);
  at = FRAME_LIMITS.windowMs - 1;
  expect(count.hears(1)).toBe(false);
  at = FRAME_LIMITS.windowMs;
  expect([count.hears(FRAME_LIMITS.letters), count.hears(1), count.opens()]).toEqual([true, false, true]);
});
