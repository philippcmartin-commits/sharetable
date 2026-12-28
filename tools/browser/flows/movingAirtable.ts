import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { inventedBase } from '../../../packages/server/test/moving/airtable/base.ts';
import { inventedAirtable, TOKEN } from '../../../packages/server/test/moving/airtable/invented.ts';
import type { FakeAirtable } from '../../../packages/server/test/moving/airtable/invented.ts';
import { hasFocus, reach } from '../keyboard.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { arrived, assertForgotten, rowsOf, strangersOf, toChoices } from './moving.ts';

let airtable: FakeAirtable;
const field = (page: Page) => page.getByLabel('Token', { exact: true });
const WRONG = 'patAnotherOne.00000000000000000000';

export const movingAirtable: Flow = {
  name: 'a base is moved in from an Airtable of our own, and the token stays nowhere', records: 10, sourceOnly: true,
  async beside() {
    airtable = await inventedAirtable(inventedBase(120));
    return { options: { airtable: airtable.addresses }, stop: () => airtable.stop() };
  },
  async run(stage) {
    const page = await stage.signIn('ada');
    const foreign = strangersOf(stage, page);
    await wrongToken(page);
    await backAndForth(page);
    await started(stage, page);
    await byKeyboard(stage, page);
    await refusals(stage, page);
    await narrow(stage);
    assert.deepEqual(foreign, [], 'The browser asks nobody but our own server');
    assert.deepEqual(airtable.wrong.filter((what) => !what.startsWith('no token')), [], 'Nothing is asked of Airtable that nobody may ask');
  },
};

async function wrongToken(page: Page): Promise<void> {
  await toChoices(page);
  await page.getByRole('link', { name: /^Airtable/ }).click();
  await page.getByRole('heading', { name: 'Airtable: your token' }).waitFor();
  assert.deepEqual([await field(page).getAttribute('type'), await field(page).getAttribute('autocomplete')], ['password', 'off']);
  await page.getByText('data.records:read').waitFor();
  await field(page).fill('no token');
  await page.getByRole('button', { name: 'Show my bases' }).click();
  await page.getByText('This is not a whole token.').waitFor();
  assert.equal(airtable.asked.length, 0, 'What can be no token is not sent');
  await field(page).fill(WRONG);
  await page.getByRole('button', { name: 'Show my bases' }).click();
  // Beside its field, and read out with it.
  await until(() => field(page).getAttribute('aria-invalid'), (value) => value === 'true', 'The field is marked');
  const message = await page.locator(`[id="${await field(page).getAttribute('aria-describedby')}"]`).innerText();
  assert.match(message, /token/i);
  assert.equal(message.includes(WRONG), false);
  assert.equal(await field(page).inputValue(), WRONG, 'It stays, so that it can be put right');
}
/** Going back, looking at another way and coming back: nothing has to be entered twice. */
async function backAndForth(page: Page): Promise<void> {
  await field(page).fill(TOKEN);
  await page.getByRole('button', { name: 'Show my bases' }).click();
  await page.getByRole('button', { name: 'Base: Invented base' }).waitFor();
  await hasFocus(page, /^Airtable: which base$/);
  await page.getByRole('button', { name: 'Back' }).click();
  assert.equal(await field(page).inputValue(), TOKEN);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('link', { name: /^CSV files/ }).click();
  await page.getByRole('heading', { name: 'CSV files' }).waitFor();
  await page.goBack();
  await page.getByRole('link', { name: /^Airtable/ }).click();
  assert.equal(await field(page).inputValue(), TOKEN);
  await page.getByRole('button', { name: 'Show my bases' }).click();
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByRole('row', { name: /^Projects \d+ 3$/ }).waitFor();
  await page.getByText(/^1 automation comes along, switched off/).waitFor();
  await page.getByText(/about 400 records a second/).waitFor();
  await page.getByText(/For 1,000 records with comments that is about 4 minutes/).waitFor();
  await page.getByRole('heading', { name: 'Won’t come along' }).waitFor();
  await page.getByLabel('Name', { exact: true }).fill('');
  await page.getByText('The new base needs a name.').waitFor();
  await page.getByLabel('Name', { exact: true }).fill('From Airtable');
  await page.getByRole('checkbox', { name: 'Bring comments along' }).uncheck();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Look at it' }).click();
  assert.equal(await page.getByLabel('Name', { exact: true }).inputValue(), 'From Airtable', 'What was entered for the same base stays');
  assert.equal(await page.getByRole('checkbox', { name: 'Bring comments along' }).isChecked(), false);
  await page.getByRole('checkbox', { name: 'Bring comments along' }).check();
  await page.getByRole('button', { name: 'Time zone: Europe/Berlin' }).waitFor();
}
/** Holds the first page of records back, so that it can be seen under way. */
function holdRecords(): () => void {
  let isHeld = true;
  const waiting: (() => void)[] = [];
  airtable.state.fault = ({ path }, response) => {
    if (!isHeld || !/\/v0\/app/.test(path)) return false;
    waiting.push(() => { response.destroy(); });
    return true;
  };
  return () => { isHeld = false; airtable.state.fault = null; for (const go of waiting) go(); };
}
async function started(stage: Stage, page: Page): Promise<void> {
  const letGo = holdRecords();
  await page.getByRole('button', { name: 'Move it here' }).click();
  await page.getByRole('heading', { name: 'It is under way' }).waitFor();
  await page.getByRole('group', { name: 'Import of "From Airtable"' }).getByRole('button', { name: 'Stop' }).waitFor();
  await page.getByText('so delete it in Airtable, where you made it').waitFor();
  await assertForgotten(page, TOKEN, WRONG);

  // A second one has to wait, and says so.
  const other = await stage.signIn('ada');
  await toLook(other);
  await other.getByRole('button', { name: 'Move it here' }).click();
  await other.getByText('You are already moving a base from Airtable.').waitFor();
  assert.equal(await other.getByLabel('Name', { exact: true }).inputValue(), 'Invented base');
  await other.close();

  letGo();
  const base = await arrived(stage, page, 'From Airtable');
  assert.deepEqual(base.tables.map(({ name }) => name), ['Projects', 'Tasks', 'Rooms']);
  assert.equal((await rowsOf(stage, base, 'Rooms')).length, 3);
  await page.getByText(/^From Airtable, as it was on /).waitFor();
  await assertForgotten(page, TOKEN, WRONG);
}
async function toLook(page: Page): Promise<void> {
  await toChoices(page);
  await page.getByRole('link', { name: /^Airtable/ }).click();
  await field(page).fill(TOKEN);
  await page.getByRole('button', { name: 'Show my bases' }).click();
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByRole('heading', { name: 'What comes along' }).waitFor();
}
/** The whole way without the mouse. */
async function byKeyboard(stage: Stage, page: Page): Promise<void> {
  await page.goto(stage.site.url);
  const press = async (name: RegExp, key = 'Enter'): Promise<void> => { await reach(page, name); await page.keyboard.press(key); };
  await press(/^Move a base here$/);
  await page.getByRole('heading', { name: 'Move a base here', level: 1 }).waitFor();
  await press(/^Airtable/);
  await hasFocus(page, /^Airtable: your token$/);
  await until(async () => { await page.keyboard.press('Tab'); return page.evaluate("document.activeElement?.type === 'password'"); }, Boolean, 'The Tab key comes to the token');
  await page.keyboard.type(TOKEN);
  await page.keyboard.press('Enter');
  await hasFocus(page, /^Airtable: which base$/);
  await press(/^Base: Invented base$/);
  await page.keyboard.press('Enter');
  await hasFocus(page, /^Base: Invented base$/);
  await press(/^Look at it$/);
  await hasFocus(page, /^Airtable: “Invented base”$/);
  await press(/^Move it here$/);
  await hasFocus(page, /^It is under way$/);
  await page.getByRole('group', { name: 'Import of "Invented base"' }).getByText('Ready.').waitFor();
  await press(/^Open the new base$/);
  await page.getByRole('link', { name: 'Rooms' }).waitFor();
}
/** Rights that are missing, a server that is busy, and a token that is deleted between two steps. */
async function refusals(stage: Stage, page: Page): Promise<void> {
  airtable.state.scopes = ['schema.bases:read', 'data.records:read'];
  await page.goto(stage.site.url);
  await toLook(page);
  assert.equal(await page.getByRole('checkbox', { name: 'Bring comments along' }).isDisabled(), true);
  await page.getByText('This token may not read comments.').waitFor();
  airtable.state.scopes = ['schema.bases:read'];
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByText('This token may not read records').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Move it here' }).isDisabled(), true);
  airtable.state.scopes = ['schema.bases:read', 'data.records:read', 'data.recordComments:read'];

  await page.getByRole('button', { name: 'Back' }).click();
  await page.route('**/airtable/look', (route) => route.fulfill({ status: 503, json: { error: { code: 'busy', message: 'Airtable takes too long to answer', path: [], retryAfter: 30 } } }));
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByText('Airtable takes too long to answer. What you entered stays here. Try again in 30 seconds.').waitFor();
  await page.unroute('**/airtable/look');
  await page.route('**/airtable/look', (route) => route.abort());
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByText('The server can’t be reached. What you entered stays here.').waitFor();
  await page.unroute('**/airtable/look');

  airtable.state.fault = (_, response) => { response.writeHead(401, { 'content-type': 'application/json' }).end('{"error":{"type":"AUTHENTICATION_REQUIRED"}}'); return true; };
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByRole('heading', { name: 'Airtable: your token' }).waitFor();
  assert.equal(await field(page).getAttribute('aria-invalid'), 'true');
  airtable.state.fault = null;
}
async function narrow(stage: Stage): Promise<void> {
  const page = await stage.signIn('ada', '/', { width: 320, height: 640 });
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(stage.site.url);
    await toChoices(page);
    await fits(page);
    await page.getByRole('link', { name: /^Airtable/ }).click();
    await fits(page);
    await field(page).fill(TOKEN);
    await page.getByRole('button', { name: 'Show my bases' }).click();
    await page.getByRole('button', { name: 'Look at it' }).click();
    await page.getByRole('heading', { name: 'What comes along' }).waitFor();
    await fits(page);
  }
}
