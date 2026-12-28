import { expect, it } from 'vitest';
import { PASSWORD } from '../accounts/world.ts';
import { MINUTE, office } from './office.ts';

/** The subject and the last line, which says how to turn mails off. */
const parts = (mail: { subject: string; text: string } | undefined) => [mail?.subject, mail?.text.trimEnd().split('\r\n').at(-1)?.replace(/https?:.*/, '…')];

it('a mail is in the language of whoever gets it, not of whoever caused it', async () => {
  const o = await office();
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  const next = async () => { await o.say(`@[${o.benId}]`); o.pass(5 * MINUTE); await o.round(); return parts(o.fake.taken.at(-1)); };
  await o.must(o.ada, 'PUT', '/me/language', { language: 'fr' });
  expect(await next()).toEqual(['Ada mentioned you in a comment', 'You can turn off these emails in your account: …']);
  await o.must(o.ben, 'PUT', '/me/language', { language: 'de' });
  expect(await next()).toEqual(['Ada hat dich in einem Kommentar erwähnt', 'Du kannst diese E-Mails in deinem Konto ausschalten: …']);
});
it('whoever never chose one gets that of the app where they last signed in', async () => {
  const o = await office();
  await o.turnOn();
  await o.choose({ email: 'atOnce' });
  const answer = await fetch(`${o.running.url}/api/v1/session`, {
    method: 'POST', headers: { origin: o.running.url, 'content-type': 'application/json', 'x-language': 'fr' }, body: JSON.stringify({ email: 'ben@example.com', password: PASSWORD }),
  });
  expect(answer.status).toBe(200);
  await o.say(`@[${o.benId}]`); o.pass(5 * MINUTE); await o.round();
  expect(parts(o.fake.taken.at(-1))[0]).toBe('Ada vous mentionne dans un commentaire');
});
