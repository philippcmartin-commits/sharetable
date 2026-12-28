import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { LinkLanes } from '../../src/data/viewLinks/lane.ts';
import { viewLinkHandlers } from '../../src/handlers/viewLinks.ts';
import { shop } from './shop.ts';

/** A link can go to a thousand people, or to somebody who wants the server to stand still. */
describe('questions through one link', () => {
  it('wait for each other and leave other links alone', async () => {
    const lanes = new LinkLanes();
    const [busy, quiet] = [newId('viewLink'), newId('viewLink')];
    let [running, most] = [0, 0];
    const ends: (() => void)[] = [];
    const work = () => new Promise<void>((resolve) => { running += 1; most = Math.max(most, running); ends.push(() => { running -= 1; resolve(); }); });
    const all = Array.from({ length: 64 }, () => lanes.run(busy, work));
    await expect(lanes.run(busy, work)).rejects.toMatchObject({ code: 'busy', retryAfter: 5 });
    expect(await lanes.run(quiet, () => 'at once')).toBe('at once');
    for (let done = 0; done < all.length; done += 1) { ends.shift()?.(); await new Promise((resolve) => { setImmediate(resolve); }); }
    await Promise.all(all);
    expect([most, running]).toEqual([4, 0]);
  });
  it('give their place on after an error', async () => {
    const lanes = new LinkLanes();
    const id = newId('viewLink');
    const failed = await Promise.allSettled(Array.from({ length: 20 }, () => lanes.run(id, () => { throw new Error('no'); })));
    expect(failed.every(({ status }) => status === 'rejected')).toBe(true);
    expect(await lanes.run(id, () => 1)).toBe(1);
  });
});

it('one address can look often enough for a person and not for a program, and lists have a limit for each hour', async () => {
  const s = await shop();
  const { secret } = await s.linkTo();
  const codes = new Map<string | undefined, number>();
  for (let index = 0; index < 610; index += 1) { const { code } = await s.look('x'.repeat(43)); codes.set(code, (codes.get(code) ?? 0) + 1); }
  expect(codes.get('tooManyRequests')).toBeGreaterThanOrEqual(10);
  expect(codes.get('notFound')).toBeGreaterThan(500);
  s.clock.ms += 120_000;
  s.setting('sessionRecordsPerHour', 1000);
  const { list } = (await s.records(secret)).body.head;
  let last;
  for (let index = 0; index < 505; index += 1) last = await s.records(secret, { list });
  expect(last?.code).toBe('readLimitReached');
  s.clock.ms += 3_600_000;
  expect((await s.records(secret)).status).toBe(200);
}, 30_000);

it('all addresses together have a limit for one link, and another link goes on', async () => {
  const s = await shop();
  const [busy, quiet] = [await s.linkTo(), await s.linkTo()];
  const { store, accounts } = s.running.parts;
  // Without the network in between, because no computer has six thousand addresses for this.
  const parts = { store, accounts, clock: () => s.clock.ms, access: { can: () => ({ allowed: false }) }, reach: () => null } as unknown as Parameters<typeof viewLinkHandlers>[0];
  const { viewCode } = viewLinkHandlers(parts);
  const ask = async (secret: string, from: number): Promise<string> => {
    try { await viewCode({ address: `10.1.${from >> 8}.${from & 255}`, body: { secret, pageId: s.jobsPage } } as unknown as Parameters<typeof viewCode>[0]); return 'ok'; } catch (error) { return (error as { code: string }).code; }
  };
  for (let index = 0; index < 6000; index += 1) if (await ask(busy.secret, index) !== 'notFound') throw new Error(`Question ${index} was turned away`);
  expect([await ask(busy.secret, 6001), await ask(quiet.secret, 6001)]).toEqual(['tooManyRequests', 'notFound']);
  s.clock.ms += 61_000;
  expect(await ask(busy.secret, 6001)).toBe('notFound');
}, 30_000);
