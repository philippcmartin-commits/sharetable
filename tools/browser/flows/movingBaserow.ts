import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { ACCOUNT, inventedBaserow, TOKEN } from '../../../packages/server/test/moving/baserow/invented.ts';
import type { Invented, InventedServer } from '../../../packages/server/test/moving/baserow/invented.ts';
import { f, studio } from '../../../packages/server/test/moving/baserow/studio.ts';
import { PEOPLE } from '../demoData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { arrived, assertForgotten, rowsOf, strangersOf, toChoices } from './moving.ts';

/** Never asked: the answer is no. */
const STRANGE = 'files.example';
export const movingBaserow: Flow = {
  name: 'a database is moved in from a Baserow of our own, after somebody allowed the server', records: 10,
  async run(stage) {
    const other = await inventedBaserow({ ...studio({ plan: '' }), files: { 'far.txt': 'far' } });
    let data: Invented | null = null;
    // It names files of its own, so its address has to be known first.
    const server = await inventedBaserow(new Proxy({} as Invented, { get: (_, key) => (data as unknown as Record<string | symbol, unknown>)[key] }));
    data = studio({ plan: `${server.url}/media/plan.txt`, elsewhere: `${other.url}/media/far.txt` });
    const papers = data.tables[0]?.rows[0]?.[f(16)] as object[];
    papers.push({ url: `https://${STRANGE}/strange.txt`, name: 'q_r.txt', visible_name: 'strange.txt', size: 3 });
    try { await through(stage, server, other); } finally { await server.stop(); await other.stop(); }
  },
};
async function through(stage: Stage, server: InventedServer, other: InventedServer): Promise<void> {
  const page = await stage.signIn('ada');
  const foreign = strangersOf(stage, page);
  await toChoices(page);
  await page.getByRole('link', { name: /^Baserow/ }).click();
  await page.getByRole('button', { name: 'Show the databases' }).click();
  await page.getByText('Enter the address that you open Baserow with.').waitFor();
  await page.getByText('Enter the password of your account there.').waitFor();
  assert.equal(server.asked.length, 0);

  // The own network is closed until somebody opens it.
  await page.getByLabel('Address').fill(server.url);
  await page.getByLabel('Email in Baserow').fill(ACCOUNT.email);
  await page.getByLabel('Password in Baserow').fill('a wrong password');
  await page.getByRole('button', { name: 'Show the databases' }).click();
  await page.getByText('This server is in your own network').waitFor();
  assert.equal(await page.getByLabel('Address').getAttribute('aria-invalid'), 'true');
  assert.equal(server.asked.length, 0);
  await page.getByRole('button', { name: 'Servers in your own network' }).click();
  await allow(page, [server.port, other.port]);
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).last().click();

  await page.getByRole('button', { name: 'Show the databases' }).click();
  const password = page.getByLabel('Password in Baserow');
  await page.locator('input[type=password][aria-invalid=true]').waitFor();
  assert.deepEqual([await password.getAttribute('aria-invalid'), await password.getAttribute('autocomplete'), await password.inputValue()], ['true', 'off', 'a wrong password']);

  // With a token: no name, no views, no people. What was entered for the other kind stays.
  await page.getByRole('radio', { name: /^Use a database token/ }).check();
  await page.getByLabel('Database token', { exact: true }).fill(TOKEN);
  await page.getByRole('button', { name: 'Show the databases' }).click();
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByRole('row', { name: /^Tasks 4 2$/ }).waitFor();
  assert.equal(await page.getByRole('checkbox', { name: 'Match people with the accounts here' }).count(), 0);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  assert.equal(await page.getByLabel('Address').inputValue(), server.url);
  await page.getByRole('radio', { name: /^Sign in with email/ }).check();
  await password.fill(ACCOUNT.password);
  await page.getByRole('button', { name: 'Show the databases' }).click();
  await page.getByRole('button', { name: 'Database: Projects in Studio (2 tables)' }).waitFor();
  await page.getByRole('button', { name: 'Look at it' }).click();

  await page.getByRole('heading', { name: 'Files on other servers' }).waitFor();
  await page.getByLabel('Name', { exact: true }).fill('From Baserow');
  await page.getByRole('button', { name: 'Move it here' }).click();
  await page.getByText('Say yes or no for each of the other servers first.').waitFor();
  await page.getByRole('group', { name: `Fetch files from ${other.host}?` }).getByRole('radio', { name: /^Yes/ }).check();
  await page.getByRole('group', { name: `Fetch files from ${STRANGE}?` }).getByRole('radio', { name: /^No/ }).check();
  await page.getByRole('button', { name: 'Move it here' }).click();
  await page.getByRole('heading', { name: 'It is under way' }).waitFor();
  await assertForgotten(page, TOKEN, ACCOUNT.password, 'a wrong password');

  const base = await arrived(stage, page, 'From Baserow');
  const [house] = (await rowsOf(stage, base, 'Projects')).filter(({ fields }) => fields['Name'] === 'House');
  assert.deepEqual((house?.fields['Papers'] as { filename: string }[]).map(({ filename }) => filename), ['plan.txt', 'far.txt'], 'Only files from servers that somebody agreed to');
  const { user } = await stage.site.ada.send<{ user: { id: string } }>('GET', '/session');
  assert(JSON.stringify(house?.fields['Team']).includes(user.id), 'Whoever has the same address is the same person');
  assert.deepEqual(foreign, []);
  await narrow(stage, server);
  await inSettings(stage);
}
async function allow(page: Page, ports: readonly number[]): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Servers in your own network' });
  await dialog.getByText('No server in the network is open to imports.').waitFor();
  for (const port of ports) {
    await dialog.getByLabel('Host').fill('127.0.0.1');
    await dialog.getByLabel('Port').fill(String(port));
    await dialog.getByRole('button', { name: 'Open it to imports' }).click();
    const confirm = page.getByRole('dialog').filter({ has: page.locator('input[type=password]') });
    const row = dialog.getByRole('listitem').filter({ hasText: `127.0.0.1:${port}` });
    await confirm.or(row).first().waitFor();
    if (await confirm.count() > 0) {
      await confirm.locator('input[type=password]').fill(PEOPLE[0].password);
      await page.keyboard.press('Enter');
    }
    await row.waitFor();
  }
}
async function narrow(stage: Stage, server: InventedServer): Promise<void> {
  const page = await stage.signIn('ada', '/', { width: 320, height: 640 });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(stage.site.url);
    await toChoices(page);
    await page.getByRole('link', { name: /^Baserow/ }).click();
    await fits(page);
    await page.getByLabel('Address').fill(server.url);
    await page.getByLabel('Email in Baserow').fill(ACCOUNT.email);
    await page.getByLabel('Password in Baserow').fill(ACCOUNT.password);
    await page.getByRole('button', { name: 'Show the databases' }).click();
    await page.getByRole('button', { name: 'Look at it' }).click();
    await page.getByRole('heading', { name: 'Files on other servers' }).waitFor();
    await fits(page);
  }
}
/** The same list in the settings, where a server is closed again. */
async function inSettings(stage: Stage): Promise<void> {
  const page = await stage.signIn('ada', '/admin/settings');
  const part = page.getByRole('form', { name: 'Moving bases in' });
  await part.getByRole('listitem').nth(1).waitFor();
  await part.getByRole('button', { name: /^Remove 127\.0\.0\.1:/ }).first().click();
  await page.getByRole('dialog').getByText('Nobody can move a base in from there any more.').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
  const confirm = page.getByRole('dialog').locator('input[type=password]');
  const left = await until(async () => ({ asks: await confirm.count(), servers: await part.getByRole('listitem').count() }), ({ asks, servers }) => asks > 0 || servers === 1, 'It is gone, or the password is asked for');
  if (left.asks > 0) { await confirm.fill(PEOPLE[0].password); await page.keyboard.press('Enter'); }
  await part.getByRole('listitem').nth(1).waitFor({ state: 'detached' });
  await part.getByRole('listitem').first().waitFor();
}
