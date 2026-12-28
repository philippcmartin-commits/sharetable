import { beforeAll, expect, it } from 'vitest';
import { office } from '../automationApi/office.ts';
import type { Office } from '../automationApi/office.ts';

let o: Office;
beforeAll(async () => { o = await office(); }, 30_000);
const post = async (path: string, body: string, headers: Record<string, string> = {}) => {
  const started = performance.now();
  const { status } = await fetch(`${o.running.url}/api/v1${path}`, { method: 'POST', body, headers: { origin: o.running.url, 'content-type': 'application/json', ...headers } });
  return { status, ms: performance.now() - started };
};
const nested = (depth: number, open: string, close: string): string => `${open.repeat(depth)}1${close.repeat(depth)}`;

it('a stranger can send little, however it is nested', async () => {
  for (const body of [nested(3900, '[', ']'), `{"secret":${nested(1100, '{"a":', '}')}}`]) expect((await post('/forms/open', body)).status).toBe(400);
  expect((await post('/forms/open', JSON.stringify({ secret: 'x'.repeat(20_000) }))).status).toBe(413);
});
it('deep values of people with an account end in a plain refusal, and quickly', async () => {
  const session = await o.must('ada', 'GET', '/session');
  const headers = { cookie: o.cookieOf('ada'), 'x-csrf-token': session.csrfToken as string };
  const deep = nested(200_000, '[', ']');
  const records = await post(`${o.inBase}/tables/${o.tasks}/records`, `{"records":[{"fields":{"${o.name}":${deep}}}]}`, headers);
  const query = await post(`${o.inBase}/tables/${o.tasks}/records/query`, `{"filter":${nested(5000, '{"match":"all","items":[', ']}')}}`, headers);
  expect([records.status, query.status].filter((status) => status >= 500 || status < 400)).toEqual([]);
  expect(Math.max(records.ms, query.ms)).toBeLessThan(3000);
});
