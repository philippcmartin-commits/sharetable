import { beforeAll, beforeEach, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { meant } from '../pages/meant.ts';
import { HIDDEN, shop } from './shop.ts';
import type { Shop } from './shop.ts';

/** A picture on the page can't send the secret, so its address alone has to open it, for a short while and nothing else. */
let s: Shop;
let link: { id: string; secret: string };
beforeAll(async () => { s = await shop(); }, 60_000);
beforeEach(async () => { link = await s.linkTo(); });
const address = async (secret = link.secret): Promise<string> => (await s.record(secret, s.roof)).body.fields[s.files][0].url;
const closed = async (url: string) => { const { status, text } = await s.file(url); expect([status, JSON.parse(text).error.code]).toEqual([404, 'notFound']); };

it('opens the file, without the secret or an ID of the base in the address', async () => {
  const url = await address();
  const answer = await s.file(url);
  expect([answer.status, answer.text]).toEqual([200, 'inside plan.txt']);
  expect(answer.headers.get('referrer-policy')).toBe('no-referrer');
  for (const word of [link.secret, s.base, s.portal, s.tasks]) expect(url).not.toContain(word);
  expect((await s.records(link.secret)).body.records[0].fields[s.files][0].url).toBe(url);
});
it('opens nothing once a single part of the address is another one', async () => {
  const url = await address();
  const other = await s.linkTo();
  for (const [from, to] of [[s.plan, s.secretPlan], [s.plan, s.otherPlan], [s.files, s.secretFiles], [s.roof, s.other], [s.roof, s.door], [link.id, other.id], [s.jobsPage, newId('page')]] as const) {
    expect(url).toContain(from);
    await closed(url.replace(from, to));
  }
  const until = /until=(\d+)/.exec(url)?.[1] ?? '';
  await closed(url.replace(until, String(Number(until) + 1)));
  await closed(`${url}&item=0`);
  await closed(url.replace(/proof=./, (start) => (start.endsWith('A') ? 'proof=B' : 'proof=A')));
  expect((await s.file(url.replace(/proof=[^&]+/, 'proof='))).status).toBe(400);
  expect((await s.file(url.replace(s.roof, 'x'))).status).toBe(404);
});
it('ends after a few minutes, and a page that asks again gets a new one', async () => {
  const url = await address();
  const now = s.clock.ms;
  s.clock.ms += 9 * 60_000;
  expect((await s.file(url)).status).toBe(200);
  s.clock.ms += 12 * 60_000;
  await closed(url);
  expect((await s.file(await address())).status).toBe(200);
  // With the clock of the PC far back, an address isn't good for longer.
  s.clock.ms = now - 60 * 60_000;
  await closed(url);
  s.clock.ms = now;
});
it('ends at once with the link, its password, the page, the field and the record', async () => {
  let url = await address();
  await s.update(link.id, { isOn: false });
  await closed(url);
  await s.update(link.id, { isOn: true });
  expect((await s.file(url)).status).toBe(200);
  await s.update(link.id, { password: 'a new password' });
  await closed(url);
  await s.update(link.id, { password: null });
  url = await address();
  await s.change(s.roof, { [s.owner]: [s.tower] });
  await closed(url);
  await s.change(s.roof, { [s.owner]: [s.harbour] });
  expect((await s.file(url)).status).toBe(200);
  await s.must('ada', 'PUT', `${s.inBase}/field-rules`, { principal: { type: 'everyone' }, fieldId: s.files, access: 'hidden' });
  await closed(url);
  await s.dropRules();
  await s.must('ada', 'DELETE', s.at(s.jobsPage));
  await closed(url);
  expect((await meant((more) => s.send('ada', 'POST', `${s.inBase}/trash/restore`, { id: s.jobsPage, ...more }))).status).toBe(200);
  expect((await s.file(url)).status).toBe(200);
  expect((await s.file(url)).text).not.toContain(HIDDEN);
});
