import { expect, it } from 'vitest';
import { startIn } from '../app/client.ts';
import { MINUTE, office } from './office.ts';

type Office = Awaited<ReturnType<typeof office>>;
const [NOW, AHEAD] = ['2026-12-25T10:00:00.000Z', '2027-12-25T10:00:00.000Z'];
const ben = (o: Office) => `@[${o.benId}]`;
/** The clock of the computer was a year ahead and is put right. */
async function putRight(o: Office): Promise<void> {
  o.clock.ms = Date.parse(NOW);
  // Sessions from the future are over.
  await o.signIn();
}

it('after a clock that ran ahead, mails at once go on with the next news', async () => {
  const o = await office({ at: AHEAD });
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  await o.say(ben(o));
  await putRight(o);
  await o.round();
  expect(o.fake.taken, 'what was written under the wrong time').toHaveLength(1);
  await o.say(ben(o));
  await o.round();
  expect(o.fake.taken, 'waits as always').toHaveLength(1);
  o.pass(5 * MINUTE); await o.round();
  expect(o.fake.taken).toHaveLength(2);
});
it('daily mails come on the next morning, and a mail in line is not kept for a year', async () => {
  const o = await office({ at: AHEAD, fake: { answers: { MAIL: '451 later' } } });
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  await o.say(ben(o));
  o.pass(5 * MINUTE); await o.round();
  await o.choose({ email: 'daily' });
  delete o.fake.answers['MAIL'];
  await putRight(o);
  await o.round();
  expect(o.fake.taken, 'the one in line').toHaveLength(1);
  await o.say(ben(o));
  o.clock.ms = Date.parse('2026-12-26T08:00:00.000Z'); await o.round();
  expect(o.fake.taken).toHaveLength(2);
  expect(o.running.parts.store.db.prepare('SELECT next_daily_at FROM mail_choices').get()).toEqual({ next_daily_at: '2026-12-27T08:00:00.000Z' });
});
it('saving the mail server or a choice again takes over no time from the future', async () => {
  const o = await office({ at: AHEAD });
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  await putRight(o);
  await o.turnOn({ allowText: true });
  await o.choose({ email: 'daily' });
  const { db } = o.running.parts.store;
  const [server, choice] = ['mail_server', 'mail_choices'].map((table) => String(db.prepare(`SELECT since FROM ${table}`).get()?.['since']));
  expect([server, choice].map((since) => since?.slice(0, 10))).toEqual(['2026-12-25', '2026-12-25']);
});
it('a pause between two tries stays as it is, also over a new start', async () => {
  const o = await office({ fake: { answers: { MAIL: '451 later' } } });
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  await o.say(ben(o));
  o.pass(5 * MINUTE);
  o.running.parts.store.db.prepare('UPDATE mail_choices SET next_daily_at = NULL').run();
  await o.round();
  const next = () => String(o.running.parts.store.db.prepare('SELECT next_try_at FROM mails').get()?.['next_try_at']);
  for (const minutes of [1, 5, 15, 60, 240]) { o.pass(minutes * MINUTE); await o.round(); }
  expect(Date.parse(next()) - o.clock.ms).toBe(720 * MINUTE);
  const before = o.fake.connections;
  await o.running.stop();
  const again = await startIn(o.folder, o.options);
  await again.parts.post.round();
  expect(o.fake.connections).toBe(before);
});
