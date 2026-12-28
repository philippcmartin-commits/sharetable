import assert from 'node:assert/strict';
import type { Page, WebSocket } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { cell, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA, BEN] = PEOPLE;
export const signing: Flow = {
  name: 'a session that ends covers the page and keeps what was written for the same person only, and signing out is only shown when it is true', records: 60,
  async run(stage) {
    const page = await stage.signIn('ben', stage.projects);
    await nothingUnsaved(stage, page);
    await samePerson(stage, page);
    await otherAccount(stage, page);
    await otherTab(stage, page);
    await signOut(stage, page);
  },
};
const cover = (page: Page) => page.getByRole('dialog', { name: 'Sign in again, Ben Okoye' });
/** A role with fewer rights ends all sessions of a person, one with more ends none. */
const giveRole = (stage: Stage, role: string): Promise<unknown> => stage.site.ada.send('PUT', `/bases/${stage.site.baseId}/access`, { principal: { type: 'user', id: stage.site.benId }, scope: { level: 'base', id: stage.site.baseId }, role });
const titleOf = async (stage: Stage, row: number): Promise<unknown> => (await stage.records())[row]?.fields[stage.fieldId('Title')];
async function enter(page: Page, { email, password }: { email: string; password: string }): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

/** Then there is no reason to keep anything. */
async function nothingUnsaved(stage: Stage, page: Page): Promise<void> {
  await cell(page, 0, 0).waitFor();
  await giveRole(stage, 'commenter');
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  assert(!/Productions|Budget/.test(await page.content()), 'Something of the page is still in memory');
  await giveRole(stage, 'creator');
  await enter(page, BEN);
  await cell(page, 0, 0).waitFor();
}
/** Finding 9. */
async function samePerson(stage: Stage, page: Page): Promise<void> {
  const sockets: WebSocket[] = [];
  page.on('websocket', (socket) => { sockets.push(socket); });
  // Those of the page before are gone with it.
  page.on('request', (request) => { if (request.isNavigationRequest()) sockets.length = 0; });
  await page.reload();
  await cell(page, 2, 0).click();
  await page.keyboard.type('Half a sentence');
  await giveRole(stage, 'editor');
  await cover(page).waitFor();
  // Nothing of the page can be seen or read out, and no connection goes on.
  const text = await page.locator('body').innerText();
  for (const secret of ['Productions', 'Projects', 'Half a sentence', 'Budget']) assert(!text.includes(secret), `"${secret}" can still be read`);
  assert.equal(await page.title(), 'ShareTable');
  await until(() => Promise.resolve(sockets.map((socket) => socket.isClosed())), (closed) => closed.length > 0 && !closed.includes(false), 'Every live connection is closed');
  for (let press = 0; press < 10; press += 1) await page.keyboard.press('Escape');
  await cover(page).waitFor();
  assert.equal(await cover(page).getByLabel('Email').getAttribute('readonly'), '');
  await cover(page).getByLabel('Password').fill('not the password');
  await page.keyboard.press('Enter');
  await cover(page).getByText('Email address or password is wrong.').waitFor();
  // What changed in the meantime is there afterwards.
  const [first] = await stage.records();
  await stage.site.ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: first?.id, fields: { [stage.fieldId('Title')]: 'Changed meanwhile' } }] });
  await cover(page).getByLabel('Password').fill(BEN.password);
  await page.keyboard.press('Enter');
  await cover(page).waitFor({ state: 'detached' });
  // The grid holds the record that was written in where it is, until another cell is chosen.
  await cell(page, 6, 0).click();
  await cell(page, 0, 0).getByText('Changed meanwhile').waitFor();
  const waiting = page.getByRole('alert').filter({ hasText: 'not saved yet' });
  await waiting.getByText('Half a sentence').waitFor();
  await waiting.getByRole('button', { name: 'Try again' }).click();
  await until(() => titleOf(stage, 2), (title) => title === 'Half a sentence', 'What was written is saved after signing in again');
}
async function otherAccount(stage: Stage, page: Page): Promise<void> {
  await cell(page, 3, 0).click();
  await page.keyboard.type('Only for Ben');
  await giveRole(stage, 'commenter');
  await cover(page).getByText('did not save is lost').waitFor();
  await cover(page).getByRole('button', { name: 'Use another account' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  await enter(page, ADA);
  await page.getByRole('heading', { name: 'Workspaces' }).waitFor();
  await page.goto(`${stage.site.url}${stage.projects}`);
  await cell(page, 3, 0).waitFor();
  assert(!(await page.content()).includes('Only for Ben'), 'Ada sees what Ben wrote');
}
/** Tabs share the session. Whoever signs in in one of them must not find the things of the other person in the next. */
async function otherTab(stage: Stage, page: Page): Promise<void> {
  const second = await page.context().newPage();
  await second.goto(stage.site.url);
  await second.getByRole('heading', { name: 'Workspaces' }).waitFor();
  await cell(page, 4, 0).click();
  await page.keyboard.type('Only for Ada');
  await second.getByRole('button', { name: ADA.name }).click();
  await second.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  await enter(second, BEN);
  await page.getByRole('button', { name: BEN.name }).waitFor();
  assert(!(await page.content()).includes('Only for Ada'), 'Ben sees what Ada wrote');
  await second.close();
}
/** Finding 7. */
async function signOut(stage: Stage, page: Page): Promise<void> {
  await page.goto(`${stage.site.url}${stage.projects}`);
  await cell(page, 0, 0).waitFor();
  await page.route('**/api/v1/session', (route) => (route.request().method() === 'DELETE' ? route.abort() : route.continue()));
  await page.getByRole('button', { name: BEN.name }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  const message = page.getByRole('region', { name: 'Messages' }).filter({ hasText: 'You are still signed in. Try again.' });
  await message.waitFor();
  await cell(page, 0, 0).waitFor();
  await page.unroute('**/api/v1/session');
  await message.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  await page.goBack();
  await page.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
  assert(!(await page.content()).includes('Changed meanwhile'), 'The button "back" shows the page of before');
}
