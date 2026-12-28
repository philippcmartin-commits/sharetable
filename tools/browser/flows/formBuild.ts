import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

interface Found { records: { id: string; fields: Record<string, unknown> }[] }
/** The records with this title as the server has them. */
export const titled = async (stage: Stage, title: string): Promise<Found['records']> => (await stage.site.ada.send<Found>('POST', `${stage.projectsApi}/records/query`,
  { filter: { match: 'all', items: [{ field: stage.fieldId('Title'), operator: 'is', value: title }] } })).records;
/** Opens the list of a question and takes one entry. */
export async function choose(page: Page, question: string, name: string | RegExp, search = ''): Promise<void> {
  await page.getByRole('button', { name: `${question}, change` }).click();
  if (search) await page.getByRole('combobox', { name: `Search in ${question}` }).fill(search);
  await page.getByRole('option', { name, exact: true }).click();
}
const questions = (page: Page): Promise<string[]> => page.getByRole('list', { name: 'Questions' }).getByRole('button', { name: /^Settings of/ })
  .evaluateAll((all) => all.map((one) => (one as unknown as { title: string }).title.replace('Settings of ', '')));
const inOrder = (page: Page, wanted: string[]): Promise<string[]> => until(() => questions(page), (now) => now.join() === wanted.join(), `Expected the questions ${wanted.join()}`);

export const formBuild: Flow = {
  name: 'a form is built with a condition and a linked record, and a member fills it in: nothing typed is lost, and a double click saves one record', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    await build(page);
    await look(page);
    await fillIn(stage, new URL(page.url()).pathname);
  },
};
async function build(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New view' }).click();
  await page.getByRole('radio', { name: 'Form' }).check();
  await page.getByLabel('Name').fill('Ideas');
  await page.getByRole('button', { name: 'Create view' }).click();
  await page.getByRole('heading', { name: 'Ideas', level: 2 }).waitFor();
  await page.getByText('It is calculated from other fields.').first().waitFor();
  for (const name of ['Tags', 'Hours', 'Progress', 'Start', 'End', 'Meeting', 'Length', 'Rating', 'Approved', 'Lead', 'Team', 'Files', 'Notes']) {
    await page.getByRole('button', { name: `More about ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Take out of the form' }).click();
  }
  await inOrder(page, ['Title', 'Status', 'Client', 'Budget']);
  await page.getByRole('button', { name: 'Settings of Budget' }).click();
  const settings = page.getByRole('region', { name: 'Settings of Budget' });
  await settings.getByRole('button', { name: 'Condition' }).click();
  await settings.getByLabel('Field').selectOption({ label: 'Status' });
  await settings.getByRole('group', { name: 'Value' }).getByRole('button').click();
  await page.getByRole('option', { name: 'Planned' }).click();
  await page.getByText('Only asked if a condition is true').waitFor();
  // A condition can only look back, so the two never change places. With the keyboard, as somebody without a mouse does it.
  await page.getByRole('button', { name: 'More about Status' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Move down' }).press('Enter');
  await inOrder(page, ['Title', 'Client', 'Status', 'Budget']);
  await page.getByRole('button', { name: 'More about Status' }).click();
  await page.getByRole('menuitem', { name: 'Move down' }).click();
  await page.getByText('“Budget” is only asked depending on “Status”').waitFor();
  await inOrder(page, ['Title', 'Client', 'Status', 'Budget']);
  const card = (name: string): Locator => page.getByRole('list', { name: 'Questions' }).getByRole('listitem').filter({ has: page.getByRole('button', { name: `Settings of ${name}` }) });
  await card('Client').dragTo(card('Title'), { sourcePosition: { x: 20, y: 12 }, targetPosition: { x: 20, y: 8 } });
  await inOrder(page, ['Client', 'Title', 'Status', 'Budget']);
  await page.getByRole('button', { name: 'Settings of Title' }).click();
  await page.getByLabel('Question', { exact: true }).fill('What is it called?');
  await page.getByLabel('It needs an answer').check();
  // Written without asking, and nobody who fills in the form sees it.
  await page.getByRole('button', { name: 'Add Hours' }).click();
  await page.getByLabel('Always write the same, without asking').check();
  await page.getByRole('group', { name: 'Value for Hours' }).getByRole('textbox').fill('7');
  await page.getByText('Always written, not asked').waitFor();
  await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor();
}
async function look(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Look at it' }).click();
  await page.getByText('Nothing is sent.').waitFor();
  await page.getByLabel('What is it called?').fill('Only a look');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByText('This was only a look at the form').waitFor();
}
async function fillIn(stage: Stage, path: string): Promise<void> {
  const page = await stage.signIn('ben', path, { width: 390, height: 780 });
  await page.getByRole('heading', { name: 'Ideas', level: 1 }).last().waitFor();
  assert.equal(await page.getByRole('button', { name: 'Build' }).count(), 0, 'An editor is offered to build the form');
  assert.equal(await page.getByLabel('Hours').count(), 0, 'The form shows a field that is not asked');
  await fits(page);
  const send = page.getByRole('button', { name: 'Send', exact: true });
  await send.click();
  await page.getByText('This question needs an answer').waitFor();
  const title = page.getByLabel('What is it called?');
  assert.equal(await title.evaluate((input) => input === (input as unknown as { ownerDocument: { activeElement: unknown } }).ownerDocument.activeElement), true, 'The question with the mistake has no focus');
  await title.fill('Built by a flow');
  assert.equal(await page.getByLabel('Budget').count(), 0, 'Budget is asked before its condition is true');
  await choose(page, 'Status', 'Planned');
  await page.getByLabel('Budget').fill('12,50');
  await choose(page, 'Client', /^Harbour .* 1$/, 'harb');
  // What was typed is still there after a look at something else, and when the server is away.
  await page.evaluate(`history.pushState(null, '', '${stage.projects}'); dispatchEvent(new PopStateEvent('popstate'))`);
  await page.getByRole('heading', { name: 'All records' }).or(page.getByLabel('Search in this view')).first().waitFor();
  await page.goBack();
  await until(() => title.inputValue(), (now) => now === 'Built by a flow', 'What was typed is gone');
  await page.route('**/forms/*', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await send.click();
  await page.getByRole('alert').filter({ hasText: 'The server cannot be reached' }).waitFor();
  assert.equal(await title.inputValue(), 'Built by a flow');
  await page.unroute('**/forms/*');
  await send.dblclick();
  await page.getByText('Your answers have arrived').waitFor();
  const records = await titled(stage, 'Built by a flow');
  assert.equal(records.length, 1, 'One filled form is one record');
  const fields = records[0]?.fields ?? {};
  assert.deepEqual([fields[stage.fieldId('Budget')], fields[stage.fieldId('Hours')]], [12.5, 7]);
  assert.equal((fields[stage.fieldId('Client')] as unknown[] | undefined)?.length, 1);
  assert.equal((await titled(stage, 'Only a look')).length, 0, 'Looking at the form saved something');
}
