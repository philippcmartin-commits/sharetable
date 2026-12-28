import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { fits } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const NAME = 'Form on the website';
interface Reply { status: number; body: { added?: { id: string }[]; tables?: { name: string }[]; error?: { code: string } } }
async function use({ site }: Stage, secret: string, method: string, path: string, body?: object): Promise<Reply> {
  const answer = await fetch(`${site.url}/api/v1/bases/${site.baseId}${path}`, { method, headers: { authorization: `Bearer ${secret}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : null });
  return { status: answer.status, body: await answer.json() as Reply['body'] };
}
const rights = (page: Page, table: string): Locator => page.getByRole('combobox', { name: `Rights in ${table}`, exact: true });
const listed = (page: Page): Locator => page.getByRole('listitem').filter({ hasText: NAME });

export const tokens: Flow = {
  name: 'a token for one table is made, does only that, gets less at once and more with the password, and the API page shows it', records: 12,
  async run(stage) {
    const page = await stage.signIn('ada', '/account');
    const { projects } = stage.site.tables;
    const secret = await make(page);
    const title = { records: [{ fields: { Title: 'From the website' } }] };
    const path = `/tables/${projects.id}/records`;
    const added = await use(stage, secret, 'POST', path, title);
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.deepEqual(Object.keys(added.body.added?.[0] ?? {}).sort(), ['fields', 'id']);
    assert.equal((await use(stage, secret, 'POST', `${path}/query`, {})).status, 404, 'It reads nothing');
    assert.deepEqual((await use(stage, secret, 'GET', '')).body.tables?.map(({ name }) => name), ['Projects']);

    await more(page);
    assert.equal((await use(stage, secret, 'POST', `${path}/query`, {})).status, 200, 'It reads now, with the same secret');
    await onApiPage(stage, page);
    await less(page);
    assert.equal((await use(stage, secret, 'POST', path, title)).status, 403, 'It adds nothing any more');
    await small(stage, page);
  },
};

async function make(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'New token' }).click();
  const create = page.getByRole('button', { name: 'Create token' });
  await page.getByLabel('Name', { exact: true }).fill(NAME);
  await create.click();
  await page.getByRole('alert').getByText('Choose at least one base.').waitFor();
  await page.getByRole('checkbox', { name: 'Productions', exact: true }).check();
  await page.getByLabel('May change things').waitFor();
  await page.getByRole('radio', { name: 'Only some tables' }).check();
  assert.equal(await page.getByLabel('May change things').count(), 0, 'Each table has its own rights');
  await create.click();
  await page.getByRole('alert').getByText('Choose at least one table of Productions, or take the base out.').waitFor();
  await page.getByText('rollups and formulas are worked out once for everybody').waitFor();
  await rights(page, 'Projects').selectOption({ label: 'Only add' });
  await page.getByText('It sees no record, not even its own').waitFor();
  await create.click();
  const shown = page.getByRole('dialog', { name: 'Copy your API token' });
  const secret = await shown.getByLabel('Secret').inputValue();
  await shown.getByRole('button', { name: 'Close' }).last().click();
  await listed(page).getByText('Productions: Projects (only add)').waitFor();
  return secret;
}

/** With the password again, because the last time is too long ago. */
async function more(page: Page): Promise<void> {
  await page.getByRole('button', { name: `Change ${NAME}` }).click();
  await rights(page, 'Projects').selectOption({ label: 'Choose single rights' });
  const single = page.getByRole('group', { name: 'Single rights in Projects' });
  await single.getByLabel('Read and write comments').check();
  assert.equal(await single.getByLabel('Read records').isChecked(), true, 'Comments need reading');
  assert.equal(await single.getByLabel('Add records').isChecked(), true);
  let asked = false;
  await page.route('**/api/v1/me/tokens/*', async (route) => {
    if (asked) return route.continue();
    asked = true;
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'passwordNeeded', message: 'Please enter your password again' } }) });
  });
  await page.getByRole('button', { name: 'Save changes' }).click();
  const question = page.getByRole('dialog', { name: 'Enter your password again' });
  await question.locator('input[type=password]').fill(PEOPLE[0].password);
  await question.locator('button[type=submit]').click();
  await listed(page).getByText('Productions: Projects (read, add, comments)').waitFor();
  await page.unroute('**/api/v1/me/tokens/*');
}

async function onApiPage({ site }: Stage, page: Page): Promise<void> {
  await page.goto(`${site.url}/${site.baseId}/api`);
  const table = page.getByRole('combobox', { name: 'Table', exact: true });
  await table.waitFor();
  const all = await table.locator('option').count();
  assert(all > 1);
  await page.getByRole('combobox', { name: 'Show what is possible with' }).selectOption({ label: `The token ${NAME}` });
  assert.deepEqual(await table.locator('option').allTextContents(), ['Projects']);
  await page.getByRole('region', { name: 'Delete records' }).getByText('This token does not allow this in this table.').waitFor();
  assert.equal(await page.getByRole('region', { name: 'Create records' }).getByText('does not allow').count(), 0);
  await page.getByRole('combobox', { name: 'Show what is possible with' }).selectOption({ label: 'Your own rights' });
  assert.equal(await table.locator('option').count(), all);
  await page.goto(`${site.url}/account`);
}

async function less(page: Page): Promise<void> {
  await page.getByRole('button', { name: `Change ${NAME}` }).click();
  await rights(page, 'Projects').selectOption({ label: 'Only read' });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await listed(page).getByText('Productions: Projects (only read)').waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0, 'Less needs no password');
}

/** The narrowest phone, light and dark, with everything open. */
async function small(stage: Stage, page: Page): Promise<void> {
  await page.setViewportSize({ width: 320, height: 700 });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.goto(`${stage.site.url}/account`);
    await page.getByRole('button', { name: `Change ${NAME}` }).click();
    await rights(page, 'Projects').selectOption({ label: 'Choose single rights' });
    await page.getByRole('group', { name: 'Single rights in Projects' }).waitFor();
    await fits(page);
    const wide = await page.evaluate("[...document.querySelectorAll('main, main section, main form, main form *')].filter((one) => one.scrollWidth > one.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(one).overflowX)).map((one) => one.className)");
    assert.deepEqual(wide, []);
  }
  await page.emulateMedia({ colorScheme: null });
}
