import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { arrived, rowsOf, strangersOf, toChoices } from './moving.ts';

const MARKUP = '<img src="https://elsewhere.example/a.png" onerror="document.title=1">';
const csv = (name: string, rows: readonly (readonly string[])[]) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\r\n')) });
const CUSTOMERS = csv('customers.csv', [['Name', 'City', 'Note'], ...Array.from({ length: 30 }, (_, index) => [`Customer ${index + 1}`, 'Oslo', index === 0 ? MARKUP : 'x'])]);
/** The last customer is unknown, and every day can be read in two ways. */
const ORDERS = csv('orders.csv', [['Order', 'Customer', 'Due', 'Old'], ...Array.from({ length: 31 }, (_, index) => [`Order ${index + 1}`, index === 30 ? 'Nobody' : `Customer ${index + 1}`, `0${(index % 9) + 1}/12/2026`, 'gone'])]);
const choose = (page: Page, files: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0]): Promise<void> => page.locator('#main input[type=file]').setInputFiles(files);
const tables = (page: Page) => page.getByRole('list', { name: 'Files that are here' });
const here = (page: Page, count: number): Promise<number> => until(() => tables(page).getByRole('listitem').count(), (found) => found === count, `${count} files are here`);

export const movingFiles: Flow = {
  name: 'CSV files become a base with a link between them, and one of them is stopped on its way', records: 10,
  async run(stage) {
    const page = await stage.signIn('ada');
    const foreign = strangersOf(stage, page);
    await toChoices(page);
    await page.getByRole('link', { name: /^CSV files/ }).click();
    await cancelled(page);
    await prepared(page);
    await answersLost(page);
    await arrivedWithLinks(stage, page);
    await numbers(stage, page);
    await many(stage, page);
    await narrow(stage);
    await withoutTheRight(stage);
    assert.deepEqual(foreign, []);
  },
};

/** One that is held back on its way, one that is no CSV file, and one that can't get through at first. */
async function cancelled(page: Page): Promise<void> {
  await page.route('**/imports/*/files', async () => { /* It never gets through. */ });
  await choose(page, [CUSTOMERS, ORDERS]);
  const list = page.getByRole('list', { name: 'Files on their way' });
  await list.getByText('waits for the ones before it').waitFor();
  await page.getByRole('button', { name: 'Move them here' }).click();
  await page.getByText('Not every file is here yet.').waitFor();
  await page.getByRole('button', { name: 'Cancel orders.csv' }).click();
  await page.getByRole('button', { name: 'Cancel customers.csv' }).click();
  await list.waitFor({ state: 'detached' });
  await page.unroute('**/imports/*/files');

  await choose(page, { name: 'book.xlsx', mimeType: 'text/csv', buffer: Buffer.from('PK\u0003\u0004 and more') });
  await list.getByText('This is an Excel file').waitFor();
  await page.getByRole('button', { name: 'Take book.xlsx off the list' }).click();

  await page.route('**/imports/*/files', (route) => route.abort());
  await choose(page, CUSTOMERS);
  await list.getByText('The server can’t be reached.').waitFor();
  await page.unroute('**/imports/*/files');
  await page.getByRole('button', { name: 'Try customers.csv again' }).click();
  await here(page, 1);
}
/** A link, an unclear day, a column that stays behind, another name, and a file that is read in another way. */
async function prepared(page: Page): Promise<void> {
  await choose(page, ORDERS);
  await here(page, 2);
  await page.reload();
  await here(page, 2);
  const link = page.getByRole('checkbox', { name: 'Link “Customer” of orders to customers' });
  await page.getByText('30 of 31 names are in customers. The other one isn’t linked').waitFor();
  assert.equal(await link.isChecked(), false, 'It is only offered');
  await page.getByRole('button', { name: 'Check orders.csv' }).click();
  const card = tables(page).getByRole('listitem').filter({ hasText: 'orders.csv' });
  await card.getByLabel('Name of the table').fill('Sales');
  await card.getByLabel('Name of column 1').fill('Number');
  await card.getByLabel('Take column 4').uncheck();
  await card.getByLabel('The first row has the names of the columns').uncheck();
  await card.getByText('32 rows').waitFor();
  assert.equal(await card.getByLabel('Name of column 1').inputValue(), 'Number', 'What was changed stays');
  assert.equal(await card.getByLabel('Name of column 2').inputValue(), 'Column 2');
  await card.getByLabel('The first row has the names of the columns').check();
  await card.getByText('31 rows').waitFor();
  assert.deepEqual([await card.getByLabel('Name of column 2').inputValue(), await card.getByLabel('Take column 4').isChecked()], ['Customer', false]);

  await page.getByRole('button', { name: 'Move them here' }).click();
  await page.getByText('Say which part of the dates is the day first.').waitFor();
  const question = page.getByRole('group', { name: 'What does 01/12/2026 mean in “Due” of “Sales”?' });
  assert.equal(await question.getByRole('radio', { checked: true }).count(), 0, 'Nothing is guessed');
  await card.getByRole('cell', { name: '01/12/2026' }).first().waitFor();
  await question.getByRole('radio', { name: /^1 December 2026/ }).check();
  await card.getByRole('cell', { name: '2026-12-01' }).first().waitFor();
  await page.getByRole('checkbox', { name: 'Link “Customer” of Sales to customers' }).check();
  await card.getByText('Link to customers').waitFor();
  await page.getByRole('button', { name: 'Check customers.csv' }).click();
  await page.getByRole('cell', { name: MARKUP }).waitFor();
  assert.equal(await page.locator('#main img').count(), 0, 'What stands in a file is text');
  await page.getByLabel('Name', { exact: true }).fill('From files');
}
/** The server began, but its answer never came. A second try doesn't make a second base. */
async function answersLost(page: Page): Promise<void> {
  await page.route('**/imports/*/start', async (route) => { await route.fetch(); await route.abort(); });
  await page.getByRole('button', { name: 'Move them here' }).click();
  await page.getByText('The server can’t be reached. What you entered stays here.').waitFor();
  await page.unroute('**/imports/*/start');
  await page.getByRole('button', { name: 'Move them here' }).click();
  await page.getByRole('heading', { name: 'It is under way' }).waitFor();
}
async function arrivedWithLinks(stage: Stage, page: Page): Promise<void> {
  const base = await arrived(stage, page, 'From files');
  await page.getByRole('button', { name: /^Show the original of Sales \/ Customer, row 32/ }).click();
  await page.getByText('Nobody', { exact: true }).waitFor();
  assert.deepEqual(base.tables.map(({ name }) => name).toSorted(), ['Sales', 'customers']);
  const [sales, customers] = [await rowsOf(stage, base, 'Sales'), await rowsOf(stage, base, 'customers')];
  assert.deepEqual([sales[0]?.fields['Number'], sales[0]?.fields['Due'], 'Old' in (sales[0]?.fields ?? {})], ['Order 1', '2026-12-01', false]);
  assert(JSON.stringify(sales[0]?.fields['Customer']).includes(customers[0]?.id ?? '-'), 'It leads to the record');
  const { workspaces } = await stage.site.ada.send<{ workspaces: { bases: { name: string }[] }[] }>('GET', '/workspaces');
  assert.equal(workspaces.flatMap(({ bases }) => bases).filter(({ name }) => name === 'From files').length, 1, 'Only one base was made');
}
/** Numbers that can be read in two ways, a quotation mark that is missing, and a server that has forgotten the files with their answers. */
async function numbers(stage: Stage, page: Page): Promise<void> {
  await page.goto(stage.site.url);
  await toChoices(page);
  await page.getByRole('link', { name: /^CSV files/ }).click();
  await choose(page, { name: 'places.csv', mimeType: 'text/csv', buffer: Buffer.from('Name;Lat\nOne;52.520\nTwo;48.137\nThree;"7') });
  await tables(page).getByText('ends inside a quoted cell that begins in line 4').waitFor();
  const start = page.getByRole('button', { name: 'Move them here' });
  await start.click();
  await page.getByText('Say what the numbers mean first.').waitFor();
  const question = page.getByRole('group', { name: 'What does 52.520 mean in “Lat” of “places”?' });
  assert.equal(await question.getByRole('radio', { checked: true }).count(), 0, 'Nothing is guessed');
  await question.getByRole('radio', { name: /^Between 52 and 53/ }).check();
  await page.route('**/imports/*/start', (route) => route.fulfill({ status: 404, json: { error: { code: 'notFound', message: 'Gone', path: ['importId'] } } }));
  await start.click();
  await page.getByText('They can be sent once more. What you set for them is gone').waitFor();
  await page.unroute('**/imports/*/start');
  await page.getByRole('button', { name: 'Send them again' }).click();
  await here(page, 1);
  assert.equal(await question.getByRole('radio', { checked: true }).count(), 0, 'The answer went away with the file');
  await question.getByRole('radio', { name: /^Between 52 and 53/ }).check();
  await start.click();
  const base = await arrived(stage, page, 'places');
  assert.deepEqual((await rowsOf(stage, base, 'places')).map(({ fields }) => fields['Lat']), [52.52, 48.137, 7]);
}
/** As much as is allowed: 50 files, and one of them with 500 columns. */
async function many(stage: Stage, page: Page): Promise<void> {
  await page.goto(stage.site.url);
  await toChoices(page);
  await page.getByRole('link', { name: /^CSV files/ }).click();
  const wide = csv('wide.csv', [Array.from({ length: 500 }, (_, index) => `Heading ${index + 1}`), Array.from({ length: 500 }, (_, index) => String(index))]);
  await choose(page, [wide, ...Array.from({ length: 50 }, (_, index) => csv(`part ${index}.csv`, [['Name', 'Amount'], ['One', '1']]))]);
  await page.getByText('One import takes 50 files. One was not taken.').waitFor();
  await here(page, 50);
  await page.getByRole('button', { name: 'Check wide.csv' }).click();
  const name = page.getByLabel('Name of column 1', { exact: true });
  await name.waitFor();
  await name.fill('');
  const began = Date.now();
  await name.pressSequentially('Ten signs.');
  assert(Date.now() - began < 5000, `Writing stays quick with 500 columns: ${Date.now() - began} ms`);
  await page.getByRole('button', { name: 'Leave out wide.csv' }).click();
  await here(page, 49);
}
async function narrow(stage: Stage): Promise<void> {
  const page = await stage.signIn('ada', '/', { width: 320, height: 640 });
  await toChoices(page);
  await page.getByRole('link', { name: /^CSV files/ }).click();
  await choose(page, [CUSTOMERS, ORDERS]);
  await here(page, 2);
  await page.getByRole('button', { name: 'Check orders.csv' }).click();
  await page.getByRole('heading', { name: 'Links between the files' }).waitFor();
  for (const scheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme: scheme }); await fits(page); }
}
/** Ben may not make bases, and Cem doesn't even know the workspace. */
async function withoutTheRight(stage: Stage): Promise<void> {
  const page = await stage.signIn('ben');
  await page.getByRole('link', { name: 'Productions' }).first().waitFor();
  assert.equal(await page.getByRole('link', { name: 'Move a base here' }).count(), 0);
  const asked: string[] = [];
  page.on('request', (request) => { asked.push(new URL(request.url()).pathname); });
  await page.goto(`${stage.site.url}/move-in/${stage.site.workspaceId}/csv`);
  await page.getByRole('heading', { name: 'No base can be moved here' }).waitFor();
  assert.deepEqual(asked.filter((path) => /^\/api\/.*(imports|airtable|baserow|moves)/.test(path)), [], 'Nothing is asked that would be refused');
}
