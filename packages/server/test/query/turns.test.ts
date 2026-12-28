import { expect, test, vi } from 'vitest';
import type { Actor } from '@sharetable/shared';
import { Turns, questionTurns } from '../../src/data/query/turns.ts';

const busy = (ms: number): void => { for (const until = performance.now() + ms; performance.now() < until;); };
/** Works for `turns` turns and says when it is done. */
async function work(who: string, turns: number, done: string[], ms = 1): Promise<void> {
  const own = new Turns({ who });
  for (let turn = 0; turn < turns; turn += 1) { await own.next(); busy(ms); }
  done.push(who);
}

test('who asks a hundred things at once does not hold up who asks one', async () => {
  const done: string[] = [];
  await Promise.all([...Array.from({ length: 100 }, () => work('ada', 5, done, 0)), work('ben', 5, done, 0), work('cy', 5, done, 0)]);
  // Of 510 turns, the first 15 go round between the three.
  expect(done.slice(0, 2).sort()).toEqual(['ben', 'cy']);
  expect(done).toHaveLength(102);
});

test('only one of them works between two looks at new requests', async () => {
  let isOn = true;
  let longest = 0;
  let last = performance.now();
  const look = (): void => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (isOn) setImmediate(look); };
  setImmediate(look);
  await Promise.all(Array.from({ length: 60 }, (_, index) => work(`person ${index % 7}`, 2, [], 5)));
  isOn = false;
  // All 60 in a row would be 300 ms.
  expect(longest).toBeLessThan(100);
});

test('whoever comes while others wait goes behind them', async () => {
  const first = new Turns();
  expect(first.due()).toBe(false);
  const waits = first.next();
  expect(new Turns().due()).toBe(true);
  await waits;
  expect(new Turns().due()).toBe(false);
});

test('a question that never ends is ended, and its breaks do not count', async () => {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  try {
    const turns = new Turns({ mostMs: 60 });
    const others = (async () => { const own = new Turns({ who: 'others' }); for (let turn = 0; turn < 20; turn += 1) { await own.next(); now += 500; } })();
    let rounds = 0;
    await expect((async () => { for (; ; rounds += 1) { now += 10; await turns.next(); } })()).rejects.toMatchObject({ code: 'tooLarge' });
    // Six times 10 ms are allowed, the seventh is too much.
    expect(rounds).toBe(6);
    await others;
    // The line goes on.
    await new Turns().next();
  } finally { clock.mockRestore(); }
});

test('the app, the API and an AI of one person share their turns, strangers with a link have their own', async () => {
  const order: string[] = [];
  const user = { kind: 'user', userId: 'usrA', sessionId: 'ses1' } as unknown as Actor;
  const token = { kind: 'token', userId: 'usrA', tokenId: 'tok1', baseIds: [], canWrite: false } as unknown as Actor;
  const link = { kind: 'formLink', formLinkId: 'lnk1', formId: 'viw1' } as unknown as Actor;
  await Promise.all([[user, 'app'], [token, 'api'], [token, 'api'], [link, 'link']].map(async ([actor, name]) => { await questionTurns(actor as Actor).next(); order.push(name as string); }));
  expect(order).toEqual(['app', 'link', 'api', 'api']);
});
