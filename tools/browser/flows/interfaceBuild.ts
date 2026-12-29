import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import type { CreatedTable } from '../../../packages/shared/src/index.ts';
import { PEOPLE } from '../demoData.ts';
import { cell, panel, shows, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

export const settingsOf = (page: Page): Locator => page.getByRole('complementary', { name: 'Settings of the page' });
/** One group of settings, unfolded. */
export async function group(page: Page, title: string): Promise<Locator> {
  const found = settingsOf(page).locator('details').filter({ has: page.locator('summary h3', { hasText: new RegExp(`^${title}$`) }) });
  if (await found.getAttribute('open') === null) await found.locator('summary').first().click();
  return found;
}
export const isSaved = (page: Page): Promise<unknown> => until(() => page.locator('[data-saving]').innerText(), (now) => now === 'Saved', 'It is saved');
export async function publish(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const text = await dialog.innerText();
  await dialog.getByRole('button', { name: 'Publish', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByText('Published', { exact: true }).waitFor();
  return text;
}
async function newPage(page: Page, kind: string): Promise<void> {
  await page.getByRole('button', { name: 'New page' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: new RegExp(`^${kind}`) }).check({ force: true });
  await dialog.getByRole('button', { name: 'Create' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.getByText('Not published', { exact: true }).waitFor();
}
/** An empty server, one person, and a base with one table that has just been made. */
async function oneTable(stage: Stage): Promise<Page> {
  const { site } = stage;
  const [ada] = PEOPLE;
  await site.ada.send('POST', '/setup', { code: site.setupCode, ...ada });
  const workspace = await site.ada.send<{ id: string }>('POST', '/workspaces', { name: 'Lakeside' });
  const base = await site.ada.send<{ id: string }>('POST', `/workspaces/${workspace.id}/bases`, { name: 'Rentals', timeZone: 'Europe/Berlin' });
  const options = [{ id: 'selAskedaaaaaaaaa', name: 'Asked', color: 'blue' }, { id: 'selPaidaaaaaaaaaa', name: 'Paid', color: 'green' }];
  const table = await site.ada.send<CreatedTable>('POST', `/bases/${base.id}/tables`, { name: 'Bookings', fields: [
    { name: 'Name', type: 'text', options: {} }, { name: 'State', type: 'singleSelect', options: { options } }, { name: 'Day', type: 'date', options: { format: 'iso' } }, { name: 'Price', type: 'currency', options: { precision: 2,
      symbol: '€' } } ] });
  await site.ada.send('POST', `/bases/${base.id}/tables/${table.id}/records`, { records: ['Lakeside', 'Old mill', 'Tower'].map((title) => ({ fields: { [table.fieldIds[0] ?? '']: title } })) });
  const page = await stage.signIn('ada', `/${base.id}/${table.id}`);
  return page;
}
export const interfaceBuild: Flow = {
  name: 'from a base with one table to a published interface with a list, a page for one record, a dashboard and a form', records: 0,
  async run(stage) {
    const page = await oneTable(stage);
    await page.getByRole('button', { name: 'New interface' }).click();
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Front desk');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'First page of Front desk' }).waitFor();
    assert.equal(await page.getByLabel('Name of the page').inputValue(), 'Bookings', 'A name is suggested');
    await page.getByRole('button', { name: 'Create' }).click();

    // The page is there with its records, and what readers will have is chosen at the side.
    await shows(cell(page, 0, 0), 'Lakeside');
    const fields = await group(page, 'Fields');
    await fields.getByRole('checkbox', { name: 'State can be changed' }).check();
    await fields.getByRole('checkbox', { name: 'Price', exact: true }).uncheck();
    await page.getByRole('columnheader', { name: /Price/ }).waitFor({ state: 'detached' });
    await (await group(page, 'Layout')).getByRole('combobox', { name: 'Show the records as' }).selectOption('kanban');
    await page.getByRole('region', { name: /Asked/ }).or(page.getByText('Asked', { exact: true })).first().waitFor();
    await page.keyboard.press('ControlOrMeta+z');
    await shows(cell(page, 0, 0), 'Lakeside');
    await (await group(page, 'Opened record')).getByRole('button', { name: 'Make a page for it' }).click();
    await page.getByText('"One of Bookings" opens for a record now.').waitFor();
    await isSaved(page);
    const said = await publish(page);
    for (const line of ['Readers don\'t have this page yet.', 'They can change State.', 'Not published yet, so readers don\'t get there from here: One of Bookings.']) assert(said.includes(line),
      `Publishing says "${line}", not only: ${said}`);
    assert(!said.includes('Price'), 'A field that is not on the page is not among what readers get');
    await page.getByRole('link', { name: /^One of Bookings/ }).click();
    await page.getByText('Not published', { exact: true }).waitFor();
    await publish(page);

    await newPage(page, 'A dashboard');
    await page.getByRole('heading', { name: 'Bookings by State' }).waitFor();
    await page.getByRole('group', { name: 'Add to the dashboard' }).getByRole('button', { name: 'Text' }).click();
    await settingsOf(page).getByLabel('Text', { exact: true }).fill('Ask **Ada** about prices.');
    await page.getByText('Ask Ada about prices.').waitFor();
    await isSaved(page);
    await publish(page);

    await newPage(page, 'A form');
    await page.getByRole('list', { name: 'Questions' }).getByText('State').first().waitFor();
    assert((await publish(page)).includes('They see none of the records that are there.'));

    // What was published is there for readers, and nothing of the builder with it.
    await page.goto(page.url().replace('?build=1', ''));
    await page.getByRole('link', { name: /^Bookings$/ }).click();
    await page.getByText('This is what readers see.').waitFor();
    await cell(page, 1, 0).click();
    await page.keyboard.press('Space');
    await panel(page).getByRole('heading', { name: 'Old mill' }).waitFor();
    await page.getByRole('button', { name: 'Edit page' }).click();
    await until(async () => page.url(), (now) => now.endsWith('?build=1'), 'The address says that it is being built');

    // Order, name, a copy, the trash and back.
    const pages = page.getByRole('list', { name: 'Pages of Front desk' });
    const names = async (): Promise<string> => (await pages.getByRole('link').locator('span').allInnerTexts()).join();
    const choose = async (of: string, what: string): Promise<void> => {
      await pages.getByRole('button', { name: `More about the page ${of}`, exact: true }).click();
      await page.getByRole('menuitem', { name: what }).click();
    };
    await until(names, (now) => now === 'Bookings,One of Bookings,Bookings in numbers,Send in Bookings', 'The pages stand in the order in which they were made');
    await choose('Bookings in numbers', 'Move up');
    await until(names, (now) => now === 'Bookings,Bookings in numbers,One of Bookings,Send in Bookings', 'One place further up');
    await choose('One of Bookings', 'Rename');
    await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Booking');
    await page.keyboard.press('Enter');
    await until(names, (now) => now === 'Bookings,Bookings in numbers,Booking,Send in Bookings', 'It has another name');
    await choose('Booking', 'Duplicate');
    await until(names, (now) => now.includes('Booking copy'), 'There is a copy');
    await page.getByText('Not published', { exact: true }).waitFor();
    await choose('Booking', 'Delete');
    await until(names, (now) => !now.includes('Booking,'), 'It is gone');
    await page.getByRole('region', { name: 'Messages' }).locator('div').filter({ hasText: 'is in the trash' }).getByRole('button', { name: 'Undo' }).click();
    await until(names, (now) => /(^|,)Booking(,|$)/.test(now), 'And back');
  },
};
