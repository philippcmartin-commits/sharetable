import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Pace } from '../../src/interfaces/dashboard/pace.ts';

let starts: number[];
/** Answers take this long. */
let takes: number;
let pace: Pace;
beforeEach(() => {
  vi.useFakeTimers();
  [starts, takes] = [[], 50];
  const from = performance.now();
  pace = new Pace(() => { starts.push(performance.now() - from); return new Promise((resolve) => { setTimeout(resolve, takes); }); });
});
afterEach(() => { pace.stop(); vi.useRealTimers(); });
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

it('asks once for many changes in a row', async () => {
  pace.now();
  await pass(100);
  for (let count = 0; count < 10; count += 1) { pace.soon(); await pass(10); }
  await pass(5000);
  expect(starts).toEqual([0, 800]);
});
it('lets every answer arrive, however often something changes meanwhile, and asks once more after the last change', async () => {
  takes = 3000;
  pace.now();
  for (let count = 0; count < 100; count += 1) { pace.soon(); await pass(100); }
  // From 3000 on it rests for twice as long as the answer took.
  expect(starts).toEqual([0, 9000]);
  await pass(60_000);
  expect(starts).toEqual([0, 9000, 18_000]);
});
it('rests ten seconds at most, and does nothing any more once it is over', async () => {
  takes = 20_000;
  pace.now();
  pace.soon();
  await pass(30_100);
  expect(starts).toEqual([0, 30_000]);
  pace.soon();
  pace.stop();
  await pass(100_000);
  expect(starts).toHaveLength(2);
});
