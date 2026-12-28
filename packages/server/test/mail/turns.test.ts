import { expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { MAILS_AT_ONCE } from '../../src/data/mail/outbox.ts';
import { PASSWORD } from '../accounts/world.ts';
import { browser } from '../app/client.ts';
import { MINUTE, office } from './office.ts';

type Office = Awaited<ReturnType<typeof office>>;
/** So many new records that all belong to this person. */
const assign = (o: Office, count: number, to: string = o.benId) =>
  o.must(o.ada, 'POST', o.records, { records: Array.from({ length: count }, () => ({ fields: { [o.fields.lead]: to } })) });
async function cleoIn(o: Office): Promise<Id<'user'>> {
  const { secret } = await o.must(o.ada, 'POST', '/users/invites', { email: 'cleo@example.com' });
  const cleo = browser(o.running.url);
  await o.must(cleo, 'POST', '/invites/accept', { secret, name: 'Cleo', password: PASSWORD });
  const { id } = (await o.must(cleo, 'GET', '/session')).user;
  await o.must(cleo, 'PATCH', '/me/notifications', { email: 'atOnce' });
  await o.must(o.ada, 'PUT', `/bases/${o.baseId}/access`, { principal: { type: 'user', id }, scope: { level: 'base', id: o.baseId }, role: 'editor' });
  return id;
}

it('news about many records are one mail with all of them, also with those that have not waited long', async () => {
  const o = await office();
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  await assign(o, 40);
  o.pass(4 * MINUTE);
  await assign(o, 1);
  o.pass(MINUTE);
  await o.round(); await o.round();
  o.pass(5 * MINUTE); await o.round();
  expect(o.fake.taken.map(({ subject }) => subject)).toEqual(['41 notifications about 41 records']);
  expect(new Set(o.fake.taken[0]?.text.match(/rec\w{14}/g)).size).toBe(41);
});
it('up to the limit each record has its own mail', async () => {
  const o = await office();
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  await assign(o, MAILS_AT_ONCE);
  o.pass(5 * MINUTE); await o.round();
  expect(o.fake.taken.map(({ subject }) => subject)).toEqual(Array(MAILS_AT_ONCE).fill('Ada assigned a record to you'));
});
it('the many mails of one person do not hold up those of others', async () => {
  const o = await office();
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  const cleo = await cleoIn(o);
  // Mails of Ben pile up, as after a day without the mail server.
  for (let count = 0; count < 4; count += 1) { await assign(o, 3); o.pass(5 * MINUTE); o.fake.answers['MAIL'] = '451 later'; await o.round(); }
  await assign(o, 2, cleo);
  delete o.fake.answers['MAIL'];
  o.pass(24 * 60 * MINUTE); await o.round();
  const order = o.fake.taken.map(({ to }) => to.split('@')[0]);
  expect(order.slice(0, 5)).toEqual(['ben', 'cleo', 'ben', 'cleo', 'ben']);
  expect(order).toHaveLength(14);
});
