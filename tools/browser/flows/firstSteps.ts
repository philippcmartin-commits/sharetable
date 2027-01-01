import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { readJoinLink } from '../../../packages/shared/src/api/joinLink.ts';
import type { JoinLink } from '../../../packages/shared/src/api/joinLink.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const PHONE = { width: 375, height: 740 };
const PASSWORD = 'nine slow trains at dusk';
const isAt = (page: Page, heading: string): Promise<void> => page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
const press = (page: Page, name: string): Promise<void> => page.getByRole('button', { name, exact: true }).click();
const step = (page: Page, name: string) => page.getByRole('navigation', { name: 'Steps' }).getByRole('listitem').filter({ hasText: name });
const says = (page: Page, name: string, state: string): Promise<string> => until(() => step(page, name).innerText(), (text) => text.includes(state), `The step ${name} should be: ${state}`);
async function linkIn(page: Page, name: string | RegExp): Promise<JoinLink> {
  const link = readJoinLink(await page.getByRole('textbox', { name }).inputValue());
  assert(link, 'This is no link to join');
  return link;
}

export const firstSteps: Flow = {
  name: 'the first steps on an empty server: each one left out on a phone, then all of them done, and somebody joins with the link', records: 0, sourceOnly: true,
  async run(stage) {
    await leaveOutAll(stage);
    const page = await signIn(stage);
    await inviteWhileClosed(page);
    const link = await letOthersIn(page, stage);
    await theRest(page);
    await joining(stage, link);
    await forMe(page, stage);
  },
};
/** The way of the installer: to the first steps at once, and the first account comes before them. */
async function leaveOutAll(stage: Stage): Promise<void> {
  const page = await stage.page(PHONE);
  await page.goto(`${stage.site.url}/first-steps?for=always#${stage.site.setupCode}`);
  await page.getByLabel('Your name').fill('Cleo Marsh');
  await page.getByLabel('Email').fill('cleo@example.com');
  for (const field of await page.locator('input[type=password]').all()) await field.fill(PASSWORD);
  await page.locator('button[type=submit]').click();
  await isAt(page, 'Let others in');
  assert.equal(await page.evaluate('fetch("/api/v1/updates").then((answer) => answer.json()).then(({ isOn }) => isOn)'), true, 'The box was ticked, so it looks for newer versions');
  assert(!page.url().includes(stage.site.setupCode ?? '#'), 'The setup code is still in the address');
  await says(page, 'Your account', 'Done');
  for (const [name, next] of [['Let others in', 'Stay awake'], ['Stay awake', 'Backups'], ['Backups', 'First workspace'], ['First workspace', 'Overview']] as const) {
    await says(page, name, 'Not done');
    await fits(page);
    await press(page, 'Leave out');
    await isAt(page, next);
    assert.equal(await page.evaluate('document.activeElement.textContent'), next, 'Whoever can’t see the page has to hear the next step');
  }
  await fits(page);
  const missing = page.getByRole('region', { name: 'Overview' }).getByRole('listitem');
  assert.deepEqual((await missing.allInnerTexts()).map((text) => text.split('.')[0]), [
    'Nobody can come in from another computer yet', 'This computer may go to sleep, and then nobody reaches Toastable', 'There are no backups', 'There is no workspace yet',
  ]);
  await press(page, 'Back');
  await isAt(page, 'First workspace');
  await page.reload();
  await isAt(page, 'First workspace');
  await page.getByRole('link', { name: 'Leave the first steps' }).click();
  await page.getByText('Nothing here yet').waitFor();
  await page.close();
}
async function signIn(stage: Stage): Promise<Page> {
  const page = await stage.page();
  await page.goto(stage.site.url);
  await page.getByLabel('Email').fill('cleo@example.com');
  await page.getByLabel('Password').fill(PASSWORD);
  await press(page, 'Sign in');
  await isAt(page, 'Workspaces');
  return page;
}
async function inviteWhileClosed(page: Page): Promise<void> {
  await page.goto(new URL('/admin/users', page.url()).href);
  await press(page, 'Invite someone');
  const dialog = page.getByRole('dialog');
  await dialog.getByText('From another computer nobody can reach this Toastable yet').waitFor();
  await dialog.getByLabel('Email').fill('fay@example.com');
  await dialog.getByRole('button', { name: 'Make the link' }).click();
  await dialog.getByText('The link below works only on this computer.').waitFor();
  assert.match(await dialog.getByRole('textbox').inputValue(), /^http:\/\/localhost:\d+\/invite#/);
  await dialog.getByRole('link', { name: 'Let others in under “Network”' }).click();
  await isAt(page, 'Network');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.equal(await page.getByRole('region', { name: 'Link to join' }).count(), 0);
}
/** The usual port is taken, so the next one is suggested. Gives the link of the invite. */
async function letOthersIn(page: Page, stage: Stage): Promise<JoinLink> {
  const other = createServer();
  // Somebody else on this computer may have it already, which is just as well.
  await new Promise<void>((resolve) => { other.once('error', () => { resolve(); }).listen(4343, '127.0.0.1', resolve); });
  try {
    await page.getByRole('link', { name: 'First steps' }).click();
    await isAt(page, 'What is this computer?');
    await page.getByRole('link', { name: /^One that is always on/ }).click();
    await isAt(page, 'Let others in');
    await press(page, 'Let others in');
    await page.getByText('Another program on this computer uses this port.').waitFor();
    await says(page, 'Let others in', 'Begun');
    const isOpen = (text: string): boolean => text.includes('Whether another one gets through was not tried from here');
    const suggested = (text: string): string | undefined => /Try port \d+/.exec(text)?.[0];
    const look = (): Promise<string> => page.getByRole('region', { name: 'Let others in' }).innerText();
    for (let text = await look(); !isOpen(text);) {
      const before = suggested(text);
      assert(before, 'No other port is suggested');
      await press(page, before);
      text = await until(look, (now) => isOpen(now) || (suggested(now) ?? before) !== before, 'The next port should open, or be taken too');
    }
  } finally { other.close(); }
  await says(page, 'Let others in', 'Done');
  const link = await linkIn(page, 'Link to join');
  assert.match(link.origin, /^https:\/\/studio-pc:\d+$/);
  assert.deepEqual([link.invite, link.others], [null, [link.origin.replace('studio-pc', '192.168.7.7')]]);
  await press(page, 'Invite someone');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Email').fill('eve@example.com');
  assert.equal(await dialog.getByRole('note').count(), 0);
  await dialog.getByRole('button', { name: 'Make the link' }).click();
  const invite = await linkIn(page, 'Invite for eve@example.com');
  await dialog.getByRole('button', { name: 'Copy link' }).click();
  assert.deepEqual(readJoinLink(await page.evaluate('navigator.clipboard.readText()')), invite);
  assert.deepEqual({ ...invite, invite: null }, link);
  await dialog.getByText('Close', { exact: true }).click();
  await page.getByText(/^Invited so far: .*eve@example.com/).waitFor();
  assert(stage.site.url.startsWith('http://localhost'), 'The server for this computer is another one');
  await press(page, 'Next');
  return invite;
}
async function theRest(page: Page): Promise<void> {
  await isAt(page, 'Stay awake');
  await page.getByRole('button', { name: 'Keep this computer awake' }).waitFor();
  await press(page, 'Leave out');
  const folder = mkdtempSync(join(tmpdir(), 'toastable-first-backup-'));
  try {
    await isAt(page, 'Backups');
    await page.getByLabel('Folder', { exact: true }).fill(`"${folder}"`);
    await press(page, 'Add');
    await page.getByText('No backup has been made yet.').waitFor();
    await says(page, 'Backups', 'Begun');
    await press(page, 'Set a password');
    for (const field of await page.getByRole('dialog').locator('input[type=password]').all()) await field.fill('some words that nobody guesses');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await page.getByText('New backups are encrypted.').waitFor();
    await press(page, 'Back up now');
    await page.getByText('Last good backup').waitFor();
    await says(page, 'Backups', 'Done');
    await press(page, 'Next');
    await isAt(page, 'First workspace');
    await page.getByLabel('Name of the workspace').fill('Garden');
    await press(page, 'Create');
    await page.getByText('There already: Garden').waitFor();
    await press(page, 'Next');
    await isAt(page, 'Overview');
    assert.deepEqual((await page.getByRole('region', { name: 'Overview' }).getByRole('listitem').allInnerTexts()).map((text) => text.split(',')[0]), ['This computer may go to sleep']);
    await press(page, 'Go to the workspaces');
    await isAt(page, 'Garden');
    await page.goto(new URL('/admin/backups', page.url()).href);
    await page.getByRole('button', { name: `Stop using ${folder}` }).click();
    await page.getByText('No backups are made yet.').waitFor();
  } finally { rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}
/** On a phone, in the browser. Nothing of the secret may go anywhere. */
async function joining(stage: Stage, link: JoinLink): Promise<void> {
  // Said, because it is another page on a Mac, see below.
  const page = await stage.page(PHONE, { ignoreHTTPSErrors: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36' });
  const sent: string[] = [];
  page.on('request', (request) => { sent.push([request.url().split('#')[0], JSON.stringify(request.headers()), request.postData() ?? ''].join(' ')); });
  const origin = link.origin.replace('studio-pc', 'localhost');
  await page.goto(`${origin}/join#1.${link.fingerprint}.${link.invite}.`);
  await isAt(page, 'You are invited to Toastable');
  await page.getByText('It has to be installed on this computer').waitFor();
  const inApp = await page.getByRole('link', { name: 'Open the Toastable app' }).getAttribute('href');
  assert(inApp, 'There is no way into the app');
  assert.match(inApp, /^toastable:https:\/\//);
  assert.equal(readJoinLink(inApp.slice('toastable:'.length))?.invite, link.invite);
  // The app can't be handed a link there, so nothing may promise that.
  const mac = await stage.page(PHONE, { ignoreHTTPSErrors: true, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15' });
  await mac.goto(page.url());
  await mac.getByText('On a Mac, copy this link').waitFor();
  assert.equal(await mac.getByRole('link', { name: 'Open the Toastable app' }).count(), 0);
  await mac.getByRole('button', { name: 'Copy link' }).waitFor();
  await mac.close();
  await page.getByText('Without the app, for example on a phone').click();
  await fits(page);
  const certificate = await page.request.get(`${origin}${await page.getByRole('link', { name: 'Download the certificate' }).getAttribute('href')}`);
  assert.equal(new X509Certificate(await certificate.text()).fingerprint256.replaceAll(':', '').toLowerCase(), link.fingerprint);
  const shown = (await page.locator('code').innerText()).replaceAll(' ', '').toLowerCase();
  assert.equal(shown, link.fingerprint);
  assert(link.invite && !(await page.title()).includes(link.invite), 'The secret is in the title');
  assert.deepEqual(sent.filter((one) => one.includes(link.invite ?? '')), [], 'The secret was sent before anybody accepted');
  await press(page, 'Go on in this browser');
  await page.getByLabel('Your name').fill('Eve Tanner');
  for (const field of await page.locator('input[type=password]').all()) await field.fill('seven quiet boats at noon');
  await page.locator('button[type=submit]').click();
  await page.getByText('Nothing here yet').waitFor();
  // Whoever may not manage settings finds no first steps.
  await page.goto(`${origin}/first-steps?for=me`);
  await page.getByText('Nothing here yet').waitFor();
  await page.goto(`${origin}/join#1.${link.fingerprint?.slice(0, 40)}`);
  await isAt(page, 'This link isn’t complete');
  await page.close();
}
async function forMe(page: Page, stage: Stage): Promise<void> {
  await page.goto(`${stage.site.url}/first-steps?for=me`);
  await isAt(page, 'Backups');
  assert.deepEqual((await page.getByRole('navigation', { name: 'Steps' }).getByRole('listitem').allInnerTexts()).map((text) => text.split('\n')[0]), ['Your account', 'Backups', 'First workspace']);
}
