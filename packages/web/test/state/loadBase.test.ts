import { afterEach, expect, it, vi } from 'vitest';
import type { Id } from '@sharetable/shared';
import { currentBase, loadBase, openBase } from '../../src/state/places.ts';

const { requests, failures } = vi.hoisted((): { requests: ((name: string) => void)[]; failures: (() => void)[] } => ({ requests: [], failures: [] }));
vi.mock('../../src/api/call.ts', () => ({ setAround: () => undefined, call: () => new Promise((resolve, reject) => { requests.push((name) => { resolve({ name, tables: [] }); }); failures.push(() => { reject(new Error('offline')); }); }) }));
vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => undefined, open: () => undefined, close: () => undefined } }));

const settle = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve); });
afterEach(() => { openBase(null); requests.length = 0; failures.length = 0; });

it('whoever loads the base waits until it is there, also when somebody else asks again in the meantime', async () => {
  openBase('appA' as Id<'base'>);
  let isDone = false;
  void loadBase().then(() => { isDone = true; });
  void loadBase();
  requests[1]?.('older');
  await settle();
  expect([isDone, currentBase()]).toEqual([false, null]);
  requests[2]?.('newest');
  await settle();
  expect([isDone, currentBase()?.name]).toEqual([true, 'newest']);
});
it('nobody waits for a base that was left', async () => {
  openBase('appA' as Id<'base'>);
  const loading = loadBase();
  openBase(null);
  for (const answer of requests) answer('left');
  await loading;
  expect(currentBase()).toBeNull();
});
it('a request that was overtaken and failed takes nothing away, and whoever sent it still waits for the newest', async () => {
  openBase('appA' as Id<'base'>);
  requests[0]?.('there');
  await settle();
  let isDone = false;
  void loadBase().then(() => { isDone = true; });
  void loadBase();
  failures[1]?.();
  await settle();
  expect([isDone, currentBase()?.name]).toEqual([false, 'there']);
  requests[2]?.('newest');
  await settle();
  expect([isDone, currentBase()?.name]).toEqual([true, 'newest']);
});
