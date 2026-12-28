import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { inventedMailServer } from '../../../packages/server/test/mail/inventedServer.ts';
import type { Taken } from '../../../packages/server/test/mail/inventedServer.ts';
import { PEOPLE } from '../demoData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA, BEN] = PEOPLE;
const NORA = { email: 'nora@example.com', password: 'nine paper kites in march' };
const NEW = 'four wooden spoons at dawn';
/** Sends nothing on. */
let post: Awaited<ReturnType<typeof inventedMailServer>>;
/** All strangers of one address share 60 requests in a minute, and here all people sit at one computer. So a minute passes now and then. */
let ahead = 0;
const aMinuteLater = (): void => { ahead += 61_000; };

export const mailLinks: Flow = {
  name: 'links by mail: an invite is sent, sent again and accepted, a forgotten password becomes a new one, the old session is gone, and an owner gets no link', records: 20,
  async beside() { post = await inventedMailServer(); return { options: { clock: () => Date.now() + ahead }, stop: () => post.stop() }; },
  async run(stage) {
    await withoutMail(stage);
    await stage.site.ada.send('PUT', '/mail-server', {
      host: '127.0.0.1', port: post.port, encryption: 'none', user: null, sender: { address: 'tables@example.com', name: 'Studio' }, appAddress: stage.site.url,
    });
    await invite(stage);
    aMinuteLater();
    await forget(stage);
    aMinuteLater();
    await owner(stage);
    await byAdmin(stage);
    await narrow(stage);
  },
};
const mail = (count: number): Promise<Taken> => until(() => Promise.resolve(post.taken), ({ length }) => length >= count, `Mail number ${count} has to arrive`).then((all) => { assert.equal(all.length, count); return all[count - 1] as Taken; });
function linkIn({ text }: Taken, page: 'invite' | 'reset', stage: Stage): string {
  const links = text.match(/\S+#\S+/g) ?? [];
  assert.equal(links.length, 1);
  assert(links[0]?.startsWith(`${stage.site.url}/${page}#`), 'The link leads to the entered address');
  return links[0];
}
const home = (page: Page): Promise<void> => page.getByRole('heading', { name: /^(Workspaces|Shared with you|Welcome|Good to have you here)/ }).first().waitFor();

async function withoutMail(stage: Stage): Promise<void> {
  const page = await stage.page();
  await page.goto(stage.site.url);
  await page.getByText('Ask an admin for a link to set a new one.').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Forgot your password?' }).count(), 0);
  const users = await stage.signIn('ada', '/admin/users');
  await users.getByRole('button', { name: 'Invite someone' }).click();
  await users.getByText('Nothing is sent by mail.').waitFor();
  assert.equal(await users.getByLabel('Send it by email').count(), 0);
  await users.close();
}
async function invite(stage: Stage): Promise<void> {
  const page = await stage.signIn('ada', '/admin/users');
  await page.getByRole('button', { name: 'Invite someone' }).click();
  const dialog = page.getByRole('dialog', { name: 'Invite someone' });
  assert(await dialog.getByLabel('Send it by email').isChecked());
  await dialog.getByLabel('Email', { exact: true }).fill(NORA.email);
  await dialog.getByRole('button', { name: 'Make the link' }).click();
  const made = page.getByRole('dialog', { name: `Invite for ${NORA.email}` });
  await made.getByText(`is on its way to ${NORA.email}`).waitFor();
  assert.match(await made.getByRole('textbox').inputValue(), /\/invite#/);
  const first = await mail(1);
  assert.equal(first.subject, `${ADA.name} invites you to ShareTable`);
  await made.getByRole('button', { name: 'Close' }).last().click();
  const open = page.getByRole('region', { name: 'Open invites' }).getByRole('listitem').filter({ hasText: NORA.email });
  await open.getByText('Sent by email').waitFor();

  await open.getByRole('button', { name: /^Send the invite/ }).click();
  await made.getByText('is on its way').waitFor();
  const second = await mail(2);
  await made.getByRole('button', { name: 'Close' }).last().click();
  const nora = await stage.page();
  await nora.goto(linkIn(first, 'invite', stage));
  await nora.getByRole('heading', { name: 'This invite doesn\'t work' }).waitFor();
  // In the same tab, as somebody does who takes the newer mail then.
  await nora.goto(linkIn(second, 'invite', stage));
  assert.equal(await nora.getByLabel('Email').inputValue(), NORA.email);
  await nora.getByLabel('Your name').fill('Nora Vik');
  await nora.getByLabel('Password').fill(NORA.password);
  await nora.getByRole('button', { name: 'Create account' }).click();
  await home(nora);
  await page.reload();
  await page.getByText('Nobody has an open invite.').waitFor();
}
async function ask(page: Page, email: string): Promise<void> {
  await page.getByRole('button', { name: 'Forgot your password?' }).click();
  await page.getByRole('heading', { name: 'Forgot your password?' }).waitFor();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send the email' }).click();
  await page.getByText(`If somebody has an account with ${email}`).waitFor();
}
async function forget(stage: Stage): Promise<void> {
  const old = await stage.signIn('ben');
  const page = await stage.page();
  await page.goto(stage.site.url);
  await ask(page, 'nobody@example.com');
  await page.getByRole('button', { name: 'Back to signing in' }).click();
  await ask(page, BEN.email);
  const sent = await mail(3);
  assert.equal(sent.to, BEN.email);
  const link = linkIn(sent, 'reset', stage);
  // As mail programs do that look at links in advance. Nothing is used up, and the password is still the old one.
  const program = await stage.page();
  for (let time = 0; time < 2; time += 1) { await program.goto(link); await program.getByRole('heading', { name: 'Set a new password' }).waitFor(); }
  await program.close();
  await old.reload();
  await home(old);

  await page.goto(link);
  await page.getByLabel('New password').fill(NEW);
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  assert.equal((await mail(4)).subject, 'Your password for ShareTable was changed');
  // It hears of it by itself.
  await old.getByRole('heading', { name: /^Sign in/ }).first().waitFor();
  const signIn = async (password: string): Promise<void> => {
    await page.getByLabel('Email').fill(BEN.email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };
  await signIn(BEN.password);
  await page.getByRole('alert').first().waitFor();
  await signIn(NEW);
  await home(page);
  await old.close();
  const again = await stage.page();
  await again.goto(link);
  await again.getByLabel('New password').fill('three more words than before');
  await again.getByRole('button', { name: 'Save password' }).click();
  await again.getByText('This link was used already or is too old.').waitFor();
}
async function owner(stage: Stage): Promise<void> {
  const page = await stage.page();
  await page.goto(stage.site.url);
  await ask(page, ADA.email);
  const { to, text } = await mail(5);
  assert.equal(to, ADA.email);
  assert.match(text, /Ask another admin for a link/);
  assert.doesNotMatch(text, /https?:|#/);
}
async function byAdmin(stage: Stage): Promise<void> {
  const page = await stage.signIn('ada', '/admin/users');
  await page.getByRole('button', { name: 'More about Nora Vik' }).click();
  await page.getByRole('menuitem', { name: 'New password link' }).click();
  const dialog = page.getByRole('dialog', { name: 'New password for Nora Vik' });
  assert(await dialog.getByLabel('Send it by email').isChecked());
  await dialog.getByRole('button', { name: 'Make the link' }).click();
  await page.getByRole('dialog', { name: 'New password link' }).getByText(`is on its way to ${NORA.email}`).waitFor();
  linkIn(await mail(6), 'reset', stage);
  await page.goto(`${stage.site.url}/admin/email`);
  const log = page.getByRole('table', { name: 'Mail deliveries' });
  await log.getByRole('cell', { name: 'Somebody without an account' }).first().waitFor();
  for (const kind of ['Invite', 'New password', 'Forgotten password', 'Password changed']) await log.getByRole('cell', { name: kind, exact: true }).first().waitFor();
}
async function narrow(stage: Stage): Promise<void> {
  await stage.site.ada.send('POST', '/users/invites', { email: 'somebody.with.a.long.name@example.com', byMail: true });
  await mail(7);
  const page = await stage.page({ width: 320, height: 640 }, { locale: 'de-DE' });
  await page.goto(stage.site.url);
  await page.getByRole('button', { name: 'Passwort vergessen?' }).click();
  await page.getByRole('heading', { name: 'Passwort vergessen?' }).waitFor();
  await fits(page);
  await page.getByRole('button', { name: 'Zurück zum Anmelden' }).click();
  await page.getByLabel('E-Mail').fill(ADA.email);
  await page.getByLabel('Passwort').fill(ADA.password);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.getByRole('heading', { name: 'Arbeitsbereiche' }).waitFor();
  await page.goto(`${stage.site.url}/admin/users`);
  await page.getByText('Per E-Mail gesendet').waitFor();
  await fits(page);
  // The page scrolls inside of itself, so `fits` alone doesn't see it.
  const box = await page.getByRole('button', { name: /^Einladung für .* zurückziehen$/ }).boundingBox();
  assert(box && box.x + box.width <= 320, `The buttons of an invite are at ${JSON.stringify(box)}`);
  await page.getByRole('button', { name: 'Jemanden einladen' }).click();
  await page.getByLabel('Per E-Mail senden').waitFor();
  await fits(page);
}
