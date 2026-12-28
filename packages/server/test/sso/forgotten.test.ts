import { expect, it } from 'vitest';
import { setProviderRules } from '../../src/accounts/ways.ts';
import { fakeServer } from '../mail/fakeServer.ts';
import { APP, secretIn } from '../mail/linkOffice.ts';
import { OTHER_PASSWORD } from '../accounts/world.ts';
import { EVE, browser, must, site } from './site.ts';

/** A site with a provider that can also mail links. */
async function mailing() {
  const s = await site();
  const fake = await fakeServer();
  await must(s.ada, 'PUT', '/mail-server', { host: '127.0.0.1', port: fake.port, encryption: 'none', user: null, sender: { address: 'tables@example.com', name: '' }, appAddress: APP });
  const { asked, post } = s.running.parts;
  return { ...s, fake, async forget(email: string) { const reply = await browser(s.url).send('POST', '/password/forgotten', { email }); asked.look(); await post.round(); return reply; } };
}

it('whoever only has a provider hears its name, and gets no link', async () => {
  const s = await mailing();
  await s.person('Bob', { password: false, tied: 'number-of-bob' });
  expect((await s.forget('bob@example.com')).status).toBe(200);
  expect(s.fake.taken[0]?.text).toContain('- Company');
  expect(s.fake.taken[0]?.text).not.toContain('#');
  expect(s.db.prepare('SELECT count(*) AS n FROM account_links').get()?.['n']).toBe(0);
});
it('where nobody has a password, nobody is offered one, and a link from before ends', async () => {
  const s = await mailing();
  const bob = await s.person('Bob');
  await must(bob.who, 'POST', '/session/confirm', { password: 'quiet-Lantern-orbit-58' });
  await s.forget('bob@example.com');
  const secret = secretIn(s.fake.taken[0], 'reset');
  setProviderRules(s.accounts, { address: s.url, passwordsOff: true });
  expect(await must(s.ada, 'GET', '/sso')).toMatchObject({ passwordsOff: true, newPasswordByMail: false });
  expect((await s.forget('bob@example.com')).code).toBe('conflict');
  expect((await browser(s.url).send('POST', '/password/reset', { secret, password: OTHER_PASSWORD })).code).toBe('notFound');
});
it('a tie somebody made themselves ends with a new password by mail', async () => {
  const s = await mailing();
  const eve = await s.person('Eve');
  await s.finish(eve.who, EVE, '/me/ties', { providerId: s.providerId });
  expect(s.ties()).toHaveLength(1);
  await s.forget('eve@example.com');
  await must(browser(s.url), 'POST', '/password/reset', { secret: secretIn(s.fake.taken[0], 'reset'), password: OTHER_PASSWORD });
  expect(s.ties()).toEqual([]);
});
