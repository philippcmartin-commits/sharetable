import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/api/ApiError.ts';
import { isClosed, wayByLink } from '../../src/forms/open/wayByLink.ts';

const asked: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  asked.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
    return Response.json(url.endsWith('/forms/open') ? { title: 'T', startedAt: 'signed moment', waitSeconds: 10 } : { ok: true });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a form by link', () => {
  it('sends the secret in the body only, and what says that a person fills it in', async () => {
    const way = wayByLink('the-secret', () => 'filled by a robot');
    expect(await way.read()).toEqual({ title: 'T' });
    await way.search('fldA', 'x');
    const sending = way.send({ fldA: 'x' }, 'key-1');
    await vi.advanceTimersByTimeAsync(11_000);
    await sending;
    expect(asked.map(({ body }) => body)).toEqual([{ secret: 'the-secret' }, { secret: 'the-secret', fieldId: 'fldA', search: 'x', startedAt: 'signed moment' },
      { secret: 'the-secret', values: { fldA: 'x' }, key: 'key-1', startedAt: 'signed moment', trap: 'filled by a robot' }]);
    expect(asked.some(({ url }) => url.includes('secret'))).toBe(false);
  });
  it('waits with sending as long as the server would take the answer for a robot\'s', async () => {
    const way = wayByLink('s', () => '');
    await way.read();
    const sending = way.send({}, 'k');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    await sending;
    expect(asked).toHaveLength(2);
  });
  it('is closed for every reason alike, but not when the server is away', () => {
    expect(['notFound', 'invalidRequest', 'offline', 'tooManyRequests'].map((code) => isClosed(new ApiError(code as 'offline', '')))).toEqual([true, true, false, false]);
  });
});
