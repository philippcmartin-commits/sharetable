import assert from 'node:assert/strict';
import type { BrowserContextOptions, Page } from 'playwright-core';
import { CLIENT, inventedProvider } from '../../../packages/server/test/sso/invented.ts';
import type { InventedProvider } from '../../../packages/server/test/sso/invented.ts';
import { PEOPLE } from '../demoData.ts';
import { cell, fits, shows, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA, BEN] = PEOPLE;
const MEMBERS = [
  { sub: '1', name: ADA.name, email: ADA.email, email_verified: true }, { sub: '2', name: BEN.name, email: 'ben@elsewhere.example', email_verified: true },
  { sub: '3', name: 'Nia Farah', email: 'nia@elsewhere.example', email_verified: true }, { sub: '4', name: 'Somebody Else', email: 'else@elsewhere.example', email_verified: true },
  { sub: '5', name: 'Lou Stern', email: 'lou@example.com', email_verified: false },
];
/** It has to run before the server starts, which gets its certificate. */
let provider: InventedProvider;
/** All strangers of one address share 60 requests in a minute, and here all people sit at one computer. So a minute passes now and then. */
let ahead = 0;
const now = (): number => Date.now() + ahead;
const aMinuteLater = (): void => { ahead += 61_000; };
/** Nobody else knows the certificate of the invented provider. */
const TRUSTING: BrowserContextOptions = { ignoreHTTPSErrors: true };
const WITH = 'Sign in with Example Company';

export const sso: Flow = {
  name: 'signing in with a provider: an admin connects it, people connect their account, sign in, show who they are and accept an invite, and nobody else gets in', records: 20,
  async beside() {
    provider = await inventedProvider({ members: MEMBERS, now });
    return { options: { sso: { ca: provider.certificate }, clock: now }, stop: provider.stop };
  },
  async run(stage) {
    const page = await stage.page(undefined, TRUSTING);
    await page.goto(stage.site.url);
    assert.equal(await page.getByRole('button', { name: /^Sign in with/ }).count(), 0);
    await withPassword(page, ADA);
    await connectProvider(stage, page);
    await connectAccount(stage, page, ADA.name);
    await signIn(stage, page);
    await showWho(stage, page);
    await invite(stage);
    aMinuteLater();
    await inviteLater(stage);
    aMinuteLater();
    await stranger(stage);
    await covered(stage);
    aMinuteLater();
    await withoutPasswords(stage, page);
    await narrow(stage);
  },
};
async function withPassword(page: Page, { email, password }: { email: string; password: string }): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Workspaces' }).waitFor();
}
/** The page of the provider: whoever clicks is that person. */
async function choose(page: Page, name: string): Promise<void> {
  await page.getByRole('heading', { name: 'Who are you?' }).waitFor();
  await page.getByRole('link', { name }).click();
}
const home = (page: Page): Promise<void> => page.getByRole('heading', { name: /^(Workspaces|Shared with you|Welcome|Arbeitsbereiche)/ }).first().waitFor();

async function connectProvider(stage: Stage, page: Page): Promise<void> {
  await page.goto(`${stage.site.url}/admin/sign-in`);
  await page.getByText('Until then nobody sees a provider.').waitFor();
  const address = page.getByLabel('Address of this ShareTable');
  assert.equal(await address.inputValue(), stage.site.url);
  await address.fill('tables');
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Enter an address like https://tables.example.com.').waitFor();
  await address.fill(stage.site.url);
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Until then nobody sees a provider.').waitFor({ state: 'detached' });
  await page.getByText(`${stage.site.url}/api/v1/sso/return`).waitFor();

  await page.getByRole('button', { name: 'Connect a provider' }).click();
  const dialog = page.getByRole('dialog', { name: 'Connect a provider' });
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await dialog.getByText('Enter the client secret.').waitFor();
  await dialog.getByLabel('Name').fill('Example Company');
  await dialog.getByLabel('Issuer').fill(provider.issuer);
  await dialog.getByLabel('Client ID').fill(CLIENT.id);
  await dialog.getByLabel('Client secret').fill(CLIENT.secret);
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  // The own network is closed until somebody opens it.
  await dialog.getByText('has to be allowed below').waitFor();
  assert.equal(provider.asked.length, 0);
  await dialog.getByLabel('It runs in my own network').check();
  await dialog.getByRole('button', { name: 'Connect', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByRole('listitem').filter({ hasText: provider.issuer }).getByText('0 people are connected.').waitFor();
  assert(!(await page.content()).includes(CLIENT.secret), 'The secret is still in the page');
}
async function connectAccount(stage: Stage, page: Page, name: string): Promise<void> {
  await page.goto(`${stage.site.url}/account`);
  await page.getByRole('button', { name: 'Connect Example Company' }).click();
  await choose(page, name);
  await page.getByText('The account is connected.').waitFor();
  await page.getByRole('button', { name: 'Disconnect Example Company' }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/account');
}
async function signIn(stage: Stage, page: Page): Promise<void> {
  await page.getByRole('button', { name: ADA.name }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  await page.goto(`${stage.site.url}${stage.projects}`);
  await page.getByRole('button', { name: WITH }).click();
  await choose(page, ADA.name);
  // Where she wanted to go, and nothing of the way there in the address.
  await cell(page, 0, 0).waitFor();
  assert.equal(page.url(), `${stage.site.url}${stage.projects}`);
}
/** A provider may have let her through without asking, so a sensitive change asks once more. */
async function showWho(stage: Stage, page: Page): Promise<void> {
  await page.goto(`${stage.site.url}/admin/sign-in`);
  await page.getByRole('button', { name: 'Change Example Company' }).click();
  const dialog = page.getByRole('dialog', { name: 'Change Example Company' });
  await dialog.getByLabel('Name').fill('Example Company Ltd');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const question = page.getByRole('dialog', { name: 'Enter your password again' });
  const [other] = await Promise.all([page.context().waitForEvent('page'), question.getByRole('button', { name: 'Show it with Example Company, in a new tab' }).click()]);
  await question.getByText('After that it goes on here by itself.').waitFor();
  await choose(other, ADA.name);
  await other.getByRole('heading', { name: 'That worked' }).waitFor();
  await other.close();
  await question.waitFor({ state: 'detached' });
  await dialog.waitFor({ state: 'detached' });
  await page.getByRole('listitem').getByText('Example Company Ltd', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Change Example Company Ltd' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Example Company');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
}
async function invite(stage: Stage): Promise<void> {
  const { secret } = await stage.site.ada.send<{ secret: string }>('POST', '/users/invites', { email: 'nia@example.com', groupIds: [] });
  const page = await stage.page(undefined, TRUSTING);
  await page.goto(`${stage.site.url}/invite#${secret}`);
  await page.getByLabel('Your name').fill('Nia Farah');
  await page.getByRole('button', { name: WITH }).click();
  await choose(page, 'Nia Farah');
  await page.getByRole('button', { name: 'Nia Farah' }).waitFor();
  await page.goto(`${stage.site.url}/account`);
  await page.getByText('Connected when you accepted your invite.').waitFor();
  await page.getByText('You have no password.').waitFor();
  // Nothing to type for her, and her only way in stays.
  await page.getByRole('button', { name: 'Disconnect Example Company' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Disconnect' }).click();
  const question = page.getByRole('dialog', { name: 'Show once more who you are' });
  assert.equal(await question.locator('input').count(), 0);
  const [other] = await Promise.all([page.context().waitForEvent('page'), question.getByRole('button', { name: /in a new tab$/ }).click()]);
  await choose(other, 'Nia Farah');
  await page.getByRole('dialog').getByText('This is your only way in.').waitFor();
}
/** Lou signs in before using the invite. The provider doesn't confirm the address, so the account has nothing until Lou opens the link. */
async function inviteLater(stage: Stage): Promise<void> {
  const { ada, url, baseId } = stage.site;
  const { providers: [found] } = await ada.send<{ providers: { id: string }[] }>('GET', '/sso/providers');
  const rules = (isOn: boolean) => ada.send('PUT', `/sso/providers/${found!.id}`, {
    name: 'Example Company', issuer: provider.issuer, clientId: CLIENT.id, secret: CLIENT.secret, ownNetwork: true, checksSecondFactor: false, byAddress: isOn, domains: isOn ? ['example.com'] : [], makesAccounts: isOn, confirmsAddresses: isOn });
  await rules(true);
  const { id } = await ada.send<{ id: string }>('POST', '/groups', { name: 'Readers' });
  await ada.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'group', id }, scope: { level: 'base', id: baseId }, role: 'viewer' });
  const { secret } = await ada.send<{ secret: string }>('POST', '/users/invites', { email: 'lou@example.com', groupIds: [id] });
  const page = await stage.page(undefined, TRUSTING);
  const open = () => page.goto(`${url}/invite#${secret}`).then(() => page.reload());
  await page.goto(url);
  await page.getByRole('button', { name: WITH }).click();
  await choose(page, 'Lou Stern');
  await page.getByRole('button', { name: 'Lou Stern' }).waitFor();
  await page.getByText('Nobody has shared anything with you so far.', { exact: false }).waitFor();

  // Ben holds the link as well, and gets nothing by it.
  const ben = await stage.page(undefined, TRUSTING);
  await ben.goto(url);
  await withPassword(ben, BEN);
  await ben.goto(`${url}/invite#${secret}`);
  await ben.getByText(`This invite is for lou@example.com, and you are signed in as ${BEN.email}.`).waitFor();
  await ben.getByRole('button', { name: 'Sign in with the other account' }).click();
  await ben.getByText('This address has an account already.', { exact: false }).waitFor();
  assert.equal(await ben.getByLabel('Email').inputValue(), 'lou@example.com');
  await ben.getByRole('button', { name: WITH }).waitFor();

  await page.setViewportSize({ width: 320, height: 640 });
  await open();
  await page.getByText('You are signed in as lou@example.com.', { exact: false }).waitFor();
  await fits(page);
  await page.getByRole('button', { name: 'Accept the invite' }).click();
  await page.getByText('Studio North').first().waitFor();
  await open();
  await page.getByRole('heading', { name: 'This invite doesn\'t work' }).waitFor();
  await rules(false);
}
async function stranger(stage: Stage): Promise<void> {
  const page = await stage.page(undefined, TRUSTING);
  await page.goto(stage.site.url);
  await page.getByRole('button', { name: WITH }).click();
  await choose(page, 'Somebody Else');
  await page.getByRole('alert').getByText('Nobody here is connected with this account.').waitFor();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  // Loaded once more, or opened by somebody who began nothing.
  await page.goto(`${stage.site.url}/sso`);
  await page.getByText('This sign-in is over. Start again.').waitFor();
  const { users } = await stage.site.ada.send<{ users: { email: string }[] }>('GET', '/users');
  assert(!JSON.stringify(users).includes('elsewhere.example'), 'Somebody got an account');
}
/** The session ends over something that isn't saved. In a new tab nothing of it is lost. */
async function covered(stage: Stage): Promise<void> {
  const page = await stage.page(undefined, TRUSTING);
  await page.goto(stage.site.url);
  await withPassword(page, BEN);
  await connectAccount(stage, page, BEN.name);
  await page.goto(`${stage.site.url}${stage.projects}`);
  await cell(page, 2, 0).click();
  await page.keyboard.type('Half a sentence');
  // More rights end no session, fewer do. As an editor Ben may still save what was written.
  for (const role of ['creator', 'editor']) await stage.site.ada.send('PUT', `/bases/${stage.site.baseId}/access`, { principal: { type: 'user', id: stage.site.benId }, scope: { level: 'base', id: stage.site.baseId }, role });
  const cover = page.getByRole('dialog', { name: `Sign in again, ${BEN.name}` });
  const [other] = await Promise.all([page.context().waitForEvent('page'), cover.getByRole('button', { name: 'Sign in with a provider, in a new tab' }).click()]);
  await other.getByRole('button', { name: WITH }).click();
  await choose(other, BEN.name);
  await cover.waitFor({ state: 'detached' });
  await page.getByText('Half a sentence').first().waitFor();
  await other.close();
}
async function withoutPasswords(stage: Stage, page: Page): Promise<void> {
  await page.goto(`${stage.site.url}/admin/sign-in`);
  await page.getByText(`They keep their password: ${ADA.name}.`).waitFor();
  await page.getByLabel('Nobody signs in with a password').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('region', { name: 'Messages' }).getByText('Saved.').waitFor();
  const { secret } = await stage.site.ada.send<{ secret: string }>('POST', '/users/invites', { email: 'oli@example.com', groupIds: [] });
  const other = await stage.page(undefined, TRUSTING);
  await other.goto(`${stage.site.url}/invite#${secret}`);
  await other.getByRole('button', { name: WITH }).waitFor();
  await until(() => other.getByLabel('Password').count(), (count) => count === 0, 'Nobody is asked for a password');
  await other.goto(stage.site.url);
  await other.getByText('Here everybody signs in this way.').waitFor();
  // For whoever looks after the server the door stays open.
  await withPassword(other, ADA);
}
async function narrow(stage: Stage): Promise<void> {
  const page = await stage.page({ width: 320, height: 640 }, { ...TRUSTING, locale: 'de-DE' });
  await page.goto(stage.site.url);
  await page.getByRole('button', { name: 'Mit Example Company anmelden' }).waitFor();
  await fits(page);
  await page.getByRole('button', { name: 'Mit Example Company anmelden' }).click();
  await choose(page, ADA.name);
  await home(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(`${stage.site.url}/admin/sign-in`);
    await page.getByRole('button', { name: 'Example Company ändern' }).click();
    await page.getByLabel('Auch, wer die E-Mail-Adresse eines Kontos hier hat').check();
    await page.getByLabel('Nur Adressen dieser Domains').waitFor();
    await fits(page);
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    await fits(page);
    await page.goto(`${stage.site.url}/account`);
    await page.getByRole('button', { name: 'Verbindung mit Example Company trennen' }).waitFor();
    await fits(page);
  }
  await shows(page.locator('#ties-title'), 'Anmeldung über einen Anbieter');
}
