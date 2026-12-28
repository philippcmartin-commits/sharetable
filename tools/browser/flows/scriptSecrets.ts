import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { addStep, newAutomation, saved, settings, step } from './automation.ts';

const FIRST = 'invented-first-value-4711';
const SECOND = 'invented-second-value-0815';
const STEP = 'Ask the print shop';
interface Draft { steps: { id: string; type: string; description?: string; inputs?: Record<string, unknown>; secretNames?: string[]; outputs?: unknown[] }[] }

const part = (page: Page, name: string): Locator => settings(page).getByRole('region', { name, exact: true });
const dialog = (page: Page, name: string): Locator => page.getByRole('dialog', { name });
async function draftOf({ site: { ada, baseId } }: Stage, id: string): Promise<Draft> { return (await ada.send<{ draft: Draft }>('GET', `/bases/${baseId}/automations/${id}`)).draft; }
/** Everything the browser keeps, and what every field on the page has in it. */
const KEPT = `(async () => {
  const stored = await Promise.all((await indexedDB.databases()).map(({ name }) => new Promise((done) => {
    const opening = indexedDB.open(name);
    opening.onerror = () => done('');
    opening.onsuccess = () => {
      const all = [...opening.result.objectStoreNames];
      if (all.length === 0) return done('');
      const reading = opening.result.transaction(all).objectStore(all[0]).getAll();
      reading.onsuccess = () => { opening.result.close(); done(JSON.stringify(reading.result)); };
      reading.onerror = () => done('');
    };
  })));
  return JSON.stringify([location.href, history.state, { ...localStorage }, { ...sessionStorage }, stored, document.cookie, document.documentElement.outerHTML, [...document.querySelectorAll('input, textarea')].map((field) => field.value)]);
})()`;
async function isNowhere(page: Page, answers: readonly string[]): Promise<void> {
  const kept = await page.evaluate<string>(KEPT);
  for (const value of [FIRST, SECOND]) {
    assert(!kept.includes(value), 'The value is still in the page or in the storage of the browser');
    assert(!answers.some((text) => text.includes(value)), 'The value is in an answer of the server or in an address');
  }
}

export const scriptSecrets: Flow = {
  name: 'a script gets inputs, outputs and a secret whose value nobody sees again, shared with whom its maker wants, and whoever may not write scripts can only read it', records: 10,
  async run(stage) {
    const { site: { ada, baseId, benId } } = stage;
    const page = await stage.signIn('ada', `/${baseId}/automations`);
    const answers: string[] = [];
    page.on('response', (answer) => { answers.push(answer.url()); if (answer.url().includes('/api/')) void answer.text().then((text) => { answers.push(text); }, () => {}); });
    await newAutomation(page, STEP);
    const id = page.url().split('/').at(-1) ?? '';
    await addStep(page, 'at the beginning', 'Run a script');
    await settings(page).getByLabel('Note').fill(STEP);

    await inputsAndOutputs(stage, page, id);
    await makeAndReplace(stage, page, id);
    await isNowhere(page, answers);
    await remove(page);
    await isNowhere(page, answers);
    await reader(stage, id);
    await addresses(page);
    await ada.send('PUT', `/bases/${baseId}/permissions`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, permission: 'script.edit' });
    const ben = await stage.signIn('ben', `/${baseId}/automations`);
    await ben.getByRole('button', { name: 'Scripts of this base' }).click();
    await ben.getByRole('menuitem', { name: 'Addresses in your network' }).click();
    await dialog(ben, 'Addresses in your network').getByText('Only people who manage the settings').waitFor();
    assert.equal(await dialog(ben, 'Addresses in your network').getByLabel('Host').count(), 0, 'Without the right for the settings nothing can be added');
    await dialog(ben, 'Addresses in your network').locator('footer').getByRole('button', { name: 'Close' }).click();
    await sharing(stage, page, ben);
  },
};

async function inputsAndOutputs(stage: Stage, page: Page, id: string): Promise<void> {
  // With the keyboard: the new name has the focus and is chosen, so writing replaces it.
  const inputs = part(page, 'Inputs');
  await inputs.getByRole('button', { name: 'Add an input' }).press('Enter');
  await until(() => page.evaluate('document.activeElement.value'), (now) => now === 'input', 'The new name has the focus');
  await page.keyboard.type('title');
  await inputs.getByRole('textbox', { name: 'Value of title' }).fill('Poster');
  await inputs.getByRole('button', { name: 'Another input' }).press('Enter');
  await until(() => page.evaluate('document.activeElement.value'), (now) => now === 'input', 'The second new name has the focus');
  await page.keyboard.type('title');
  await inputs.getByText('There is already an input "title".').waitFor();
  await page.keyboard.type(' 2');
  await inputs.getByText('A name has only letters').waitFor();
  await inputs.getByRole('button', { name: /^Remove the input titl?e?$/ }).last().press('Enter');
  await until(() => inputs.getByRole('group').count(), (now) => now === 1, 'One input is left');
  const outputs = part(page, 'Outputs');
  await outputs.getByRole('button', { name: 'Add an output' }).press('Enter');
  await until(() => page.evaluate('document.activeElement.value'), (now) => now === 'output', 'The new output has the focus');
  await page.keyboard.type('price');
  await outputs.getByLabel('Kind of price').selectOption({ label: 'Number' });
  await saved(page);
  const [script] = (await draftOf(stage, id)).steps;
  assert.deepEqual([Object.keys(script?.inputs ?? {}), script?.outputs], [['title'], [{ name: 'price', type: 'number' }]]);
}

async function makeAndReplace(stage: Stage, page: Page, id: string): Promise<void> {
  await part(page, 'Secrets').getByRole('button', { name: 'New secret' }).click();
  const making = dialog(page, 'New secret');
  await making.getByLabel('Name').fill('SHOP_KEY');
  await making.getByLabel('Value').fill('short');
  await making.getByRole('button', { name: 'Save' }).click();
  await making.getByText('at least 8 characters').waitFor();
  assert.equal(await making.getByLabel('Value').getAttribute('type'), 'password');
  assert(await making.getByRole('radio', { name: 'Only me' }).isChecked(), 'At first a secret is only for whoever makes it');
  await making.getByLabel('Value').fill(FIRST);
  await making.getByRole('button', { name: 'Save' }).click();
  await page.getByText('Nobody can see its value any more').waitFor();
  await part(page, 'Secrets').getByRole('button', { name: 'Take the secret SHOP_KEY away from this step' }).waitFor();
  await saved(page);
  assert.deepEqual((await draftOf(stage, id)).steps[0]?.secretNames, ['SHOP_KEY']);

  await part(page, 'Secrets').getByRole('button', { name: 'All secrets of this base' }).click();
  const all = dialog(page, 'Secrets for scripts');
  await all.getByText(`Used by "${STEP}"`).waitFor();
  // A form within the form of another window: the browser would load the page anew.
  await page.evaluate('window.isSamePage = true');
  await all.getByRole('button', { name: 'New value for SHOP_KEY' }).click();
  // What the server can't be reached for is not kept, and says so.
  await page.route('**/secrets/*', (route) => route.abort());
  await dialog(page, 'New value for').getByLabel('Value').fill(SECOND);
  await page.keyboard.press('Enter');
  await dialog(page, 'New value for').getByText('enter it again').waitFor();
  assert.equal(await dialog(page, 'New value for').getByLabel('Value').inputValue(), '', 'The field is empty after sending');
  await page.unroute('**/secrets/*');
  await dialog(page, 'New value for').getByLabel('Value').fill(SECOND);
  await page.keyboard.press('Enter');
  await dialog(page, 'New value for').waitFor({ state: 'detached' });
  assert.equal(await page.evaluate('window.isSamePage'), true, 'The page was loaded anew');
  await all.locator('footer').getByRole('button', { name: 'Close' }).click();
  await all.waitFor({ state: 'detached' });
}

async function remove(page: Page): Promise<void> {
  await part(page, 'Secrets').getByRole('button', { name: 'All secrets of this base' }).click();
  await dialog(page, 'Secrets for scripts').getByRole('button', { name: 'Delete SHOP_KEY' }).click();
  const sure = dialog(page, 'Delete "SHOP_KEY"?');
  await sure.getByText(`It is used by "${STEP}"`).waitFor();
  await sure.getByRole('button', { name: 'Delete' }).click();
  await dialog(page, 'Secrets for scripts').getByText('There are no secrets yet.').waitFor();
  await page.keyboard.press('Escape');
  await part(page, 'Secrets').getByText('is not there, or it is not shared with you').waitFor();
}

/** Ben builds automations but may not write scripts. */
async function reader(stage: Stage, id: string): Promise<void> {
  const { site: { ada, baseId, benId } } = stage;
  await ada.send('PUT', `/bases/${baseId}/permissions`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, permission: 'automation.edit' });
  const ben = await stage.signIn('ben', `/${baseId}/automations/${id}`, { width: 1280, height: 860 });
  assert.equal(await ben.getByRole('button', { name: 'Scripts of this base' }).count(), 0, 'He has nothing to do with secrets');
  await step(ben, STEP).click();
  await settings(ben).getByText('You can read this script but not change it.').waitFor();
  await part(ben, 'Secrets').getByText('SHOP_KEY').waitFor();
  await part(ben, 'Outputs').getByText('price').waitFor();
  for (const name of ['Inputs', 'Secrets', 'Code', 'Outputs']) assert.equal(await part(ben, name).locator('button, input, select, textarea, [contenteditable=true]').count(), 0, `${name} can't be changed`);
  await ben.getByRole('button', { name: /^Add a step at the beginning/ }).click();
  await ben.getByRole('menuitem', { name: 'Find records' }).waitFor();
  assert.equal(await ben.getByRole('menuitem', { name: 'Run a script' }).count(), 0, 'A script is not offered to him');
  await ben.keyboard.press('Escape');

  // Deleting asks, because the server takes it from him for good. Undo brings it back only on the screen, and what he does next is saved all the same.
  await ben.getByRole('button', { name: 'More about step 1', exact: true }).first().click();
  await ben.getByRole('menuitem', { name: 'Delete' }).click();
  const sure = dialog(ben, `Delete "${STEP}"?`);
  await sure.getByText('not even with "Undo"').waitFor();
  await sure.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await step(ben, STEP).count(), 1);
  await ben.getByRole('button', { name: 'More about step 1', exact: true }).first().click();
  await ben.getByRole('menuitem', { name: 'Delete' }).click();
  await sure.getByRole('button', { name: 'Delete' }).click();
  await until(() => step(ben, STEP).count(), (now) => now === 0, 'The script is gone');
  await until(async () => (await draftOf(stage, id)).steps.length, (now) => now === 0, 'Also on the server');
  await ben.getByRole('button', { name: /^Undo/ }).click();
  await ben.getByText('everything else is saved').waitFor();
  assert.equal(await step(ben, STEP).count(), 0, 'It is left out');
  await addStep(ben, 'at the beginning', 'Find records');
  await until(async () => (await draftOf(stage, id)).steps.map(({ type }) => type).join(), (now) => now === 'findRecords', 'His own change is saved');
  await ben.close();
}

/** Both write scripts. Ada's secret is hers until she shares it with Ben, and when she takes it back she decides what becomes of the script he changed. */
async function sharing({ site: { ada, baseId, benId } }: Stage, page: Page, ben: Page): Promise<void> {
  const PRICES = 'Fetch prices';
  await ada.send('POST', `/bases/${baseId}/secrets`, { name: 'SHOP_KEY', value: FIRST });
  const { tables } = await ada.send<{ tables: { id: string }[] }>('GET', `/bases/${baseId}`);
  const script = { id: 'stpAskTheShop0001', type: 'runScript', description: STEP, code: "input.secret('SHOP_KEY');", inputs: {}, secretNames: ['SHOP_KEY'], outputs: [] };
  const { id } = await ada.send<{ id: string }>('POST', `/bases/${baseId}/automations`, { name: PRICES, draft: { trigger: { type: 'recordCreated', tableId: tables[0]?.id }, steps: [script] } });
  await ada.send('POST', `/bases/${baseId}/automations/${id}/publish`, {});
  const address = page.url().replace(/automations.*$/, `automations/${id}`);

  await ben.setViewportSize({ width: 1280, height: 860 });
  await ben.goto(address);
  await step(ben, STEP).click();
  await settings(ben).getByText("It uses a secret that isn't shared with you").waitFor();
  assert.equal(await part(ben, 'Code').getByRole('button', { name: 'Open the code' }).count(), 1, 'He can read the code');
  await ben.getByRole('button', { name: 'More about step 1', exact: true }).first().click();
  await ben.getByRole('menuitem', { name: 'Duplicate below' }).click();
  await ben.getByText('The copy has none of the secrets').waitFor();
  await part(ben, 'Secrets').getByRole('button', { name: 'New secret' }).waitFor();
  assert.equal(await part(ben, 'Secrets').getByText('SHOP_KEY').count(), 0, 'The copy is his, without the secret');
  await saved(ben);
  await ben.getByRole('button', { name: /^Undo/ }).click();
  await saved(ben);

  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(address);
  await page.getByRole('button', { name: 'Scripts of this base' }).click();
  await page.getByRole('menuitem', { name: 'Secrets for scripts' }).click();
  const all = dialog(page, 'Secrets for scripts');
  await all.getByText('Only you can use it').waitFor();
  await all.getByRole('button', { name: 'Who may use SHOP_KEY' }).click();
  const share = dialog(page, 'Who may use "SHOP_KEY"');
  await share.getByRole('radio', { name: 'People and groups that I choose' }).check();
  await share.getByRole('button', { name: 'Save' }).click();
  await share.getByText('Choose at least one person').waitFor();
  await share.getByRole('button', { name: /^People and groups/ }).click();
  await page.getByRole('option', { name: (await ada.send<{ users: { id: string; name: string }[] }>('GET', `/bases/${baseId}/people`)).users.find((one) => one.id === benId)?.name ?? '' }).click();
  await page.keyboard.press('Escape');
  await share.getByRole('button', { name: 'Save' }).click();
  await all.getByText('Shared with Ben').waitFor();

  // Without loading anything anew it is his to change.
  await step(ben, STEP).click();
  await part(ben, 'Outputs').getByRole('button', { name: 'Add an output' }).click();
  await saved(ben);
  await ben.getByRole('button', { name: 'Publish', exact: true }).click();
  await until(async () => (await ada.send<{ liveVersion: number; hasChanges: boolean }>('GET', `/bases/${baseId}/automations/${id}`)).hasChanges, (now) => !now, 'What Ben changed is published');

  await all.getByRole('button', { name: 'Who may use SHOP_KEY' }).click();
  await share.getByText(/"Fetch prices" \(allowed by Ben/).waitFor();
  await share.getByRole('radio', { name: 'Only me' }).check();
  await share.getByRole('button', { name: 'Save' }).click();
  await all.getByText(/goes on using it, although Ben/).waitFor();
  await all.getByRole('button', { name: 'Stop the use of SHOP_KEY in "Fetch prices"' }).click();
  await dialog(page, 'Stop the use of').getByRole('button', { name: 'Stop its use' }).click();
  await all.getByText('may not use it, so its script fails').waitFor();
  await settings(ben).getByText('is not there, or it is not shared with you').waitFor();
  await all.getByRole('button', { name: 'Allow "Fetch prices" to use SHOP_KEY' }).click();
  await dialog(page, 'Allow the use of').getByRole('button', { name: 'Allow' }).click();
  await all.getByText('may not use it, so its script fails').waitFor({ state: 'detached' });
  await settings(ben).getByText("It uses a secret that isn't shared with you").waitFor();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(address.replace(`/${id}`, ''));
  await page.getByRole('button', { name: 'Scripts of this base' }).click();
  await page.getByRole('menuitem', { name: 'Secrets for scripts' }).click();
  await all.getByRole('button', { name: 'Who may use SHOP_KEY' }).waitFor();
  await fits(page);
  await all.getByRole('button', { name: 'New secret' }).click();
  await dialog(page, 'New secret').getByRole('radio', { name: 'People and groups that I choose' }).check();
  await dialog(page, 'New secret').getByRole('button', { name: /^People and groups/ }).waitFor();
  await fits(page);
}

async function addresses(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(page.url().replace(/\/[^/]*$/, ''));
  await page.getByRole('button', { name: 'Scripts of this base' }).click();
  await page.getByRole('menuitem', { name: 'Addresses in your network' }).click();
  const list = dialog(page, 'Addresses in your network');
  await list.getByLabel('Host').fill('printer.example');
  await list.getByLabel('Port').fill('70000');
  await list.getByText('From 1 to 65535.').waitFor();
  await list.getByLabel('Port').fill('8443');
  await list.getByRole('button', { name: 'Open it to scripts' }).click();
  await confirm(page);
  await list.getByRole('listitem').getByText('printer.example:8443').waitFor();
  await fits(page);
  await list.getByRole('button', { name: 'Remove printer.example:8443' }).click();
  await dialog(page, 'Remove printer.example:8443?').getByRole('button', { name: 'Remove' }).click();
  await confirm(page);
  await list.getByText('Nothing in the network is open').waitFor();
}
/** The server asks for the password again if it was not entered a short time ago. */
async function confirm(page: Page): Promise<void> {
  const password = page.getByRole('dialog').getByLabel('Password', { exact: true });
  if (!await password.waitFor({ timeout: 1500 }).then(() => true, () => false)) return;
  await password.fill(PEOPLE[0].password);
  await page.keyboard.press('Enter');
}
