import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { cell, fits, panel } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA, BEN] = PEOPLE;
export const links: Flow = {
  name: 'links for a new password and an invite say what is true, seeing a base as somebody else is shown everywhere, and links can be copied by hand', records: 60,
  async run(stage) {
    await newPassword(stage);
    await invite(stage);
    await asSomeoneElse(stage);
    await byHand(stage);
  },
};
/** Findings 17 and 30. */
async function newPassword(stage: Stage): Promise<void> {
  const link = async (): Promise<string> => (await stage.site.ada.send<{ secret: string }>('POST', `/users/${stage.site.benId}/reset`)).secret;
  const page = await stage.page();
  await page.goto(`${stage.site.url}/reset#${await link()}`);
  await page.getByLabel('New password').fill('typed for the old link');
  const newer = await link();
  await page.evaluate(`location.hash = '#${newer}'`);
  const password = 'nine yellow kites at dawn';
  await page.getByLabel('New password').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  const note = page.getByText('Your new password is saved.');
  await note.waitFor();
  await page.getByLabel('Email').fill(BEN.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: BEN.name }).waitFor();
  // Fewer rights end the session. The sentence was about the sign-in before.
  const { baseId, benId } = stage.site;
  await stage.site.ada.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, role: 'commenter' });
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  assert.equal(await note.count(), 0, 'The sentence about the new password is there again');
  await page.getByLabel('Email').fill(BEN.email);
  await page.getByLabel('Password').fill(password);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: BEN.name }).waitFor();
  // A link that is used in a tab where the person is signed in: the page is loaded afresh, and still says it.
  await page.evaluate(`history.pushState(null, '', '/reset#${await link()}'); dispatchEvent(new PopStateEvent('popstate'))`);
  await page.getByLabel('New password').fill(password);
  await page.getByRole('button', { name: 'Save password' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  await note.waitFor();
  await page.getByLabel('Email').fill(BEN.email);
  await page.getByLabel('Password').fill(password);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: BEN.name }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  assert.equal(await note.count(), 0, 'The sentence about the new password is still there after signing out');
}
/** Finding 18. */
async function invite(stage: Stage): Promise<void> {
  const { secret } = await stage.site.ada.send<{ secret: string }>('POST', '/users/invites', { email: 'dora@example.com' });
  const page = await stage.page();
  await page.route('**/invites/look', (route) => route.fulfill({ status: 429, json: { error: { code: 'tooManyRequests', message: 'Too many requests. Wait a moment.' } } }));
  await page.goto(`${stage.site.url}/invite#${secret}`);
  await page.getByText('Too many requests').waitFor();
  assert.equal(await page.getByText('It was used already').count(), 0);
  await page.unroute('**/invites/look');
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('heading', { name: 'Create your account' }).waitFor();
  await page.evaluate('location.hash = "#not-an-invite"');
  await page.getByText('It was used already').waitFor();
}
/** Finding 13. */
async function asSomeoneElse(stage: Stage): Promise<void> {
  const page = await stage.signIn('ada', '/', { width: 390, height: 780 });
  await page.evaluate(`fetch('/api/v1/session').then((answer) => answer.json()).then(({ csrfToken }) => fetch('/api/v1/bases/${stage.site.baseId}/view-as', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken }, body: '{"userId":"${stage.site.benId}"}' }))`);
  const bar = page.getByText('You see this base as Ben Okoye. You can\'t change anything.');
  for (const path of [stage.projects, `/${stage.site.baseId}/trash`]) {
    await page.goto(`${stage.site.url}${path}`);
    await bar.waitFor();
    await fits(page);
  }
  await page.setViewportSize({ width: 1380, height: 860 });
  await bar.waitFor();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await bar.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: ADA.name }).waitFor();
}
/** Finding 32: as on a page without https. */
async function byHand(stage: Stage): Promise<void> {
  const [first] = await stage.records();
  const page: Page = await stage.signIn('ada', '/');
  await page.addInitScript('Object.defineProperty(navigator, "clipboard", { value: undefined })');
  await page.goto(`${stage.site.url}${stage.projects}/${first?.id}`);
  await cell(page, 0, 0).waitFor();
  await panel(page).getByRole('button', { name: 'More for this record' }).click();
  await page.getByRole('menuitem', { name: 'Copy link' }).click();
  await page.getByRole('dialog', { name: 'Copy the link' }).waitFor();
  const selected = '(() => { const { activeElement: at } = document; return at.value ? at.value.slice(at.selectionStart, at.selectionEnd) : getSelection().toString(); })()';
  assert.equal(await page.evaluate(selected), page.url());
  await page.goto(`${stage.site.url}/${stage.site.baseId}/api`);
  await page.getByRole('button', { name: 'Copy', exact: true }).first().click();
  await page.getByText('Copying didn\'t work').waitFor();
  assert.match(String(await page.evaluate(selected)), /^curl/);
}
