import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright-core';
import { until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { listed, settings, step } from './automation.ts';

const NAME = 'Ask for prices';
const SECRET = 'invented-print-shop-key-2207';
const at = (id: string): `stp${string}` => `stp${id.padEnd(14, 'x')}`;
const code = (address: string): string => `const { title } = input.config();
const answer = await fetch('${address}/price?of=' + encodeURIComponent(title), { headers: { Authorization: input.secret('SHOP_KEY') } });
const { price } = await answer.json();
console.log('Price of', title, price);
console.warn('Sent', input.secret('SHOP_KEY'));
output.set('price', price);`;

/** Everything in the window is replaced. Deleted first: Chromium tries to give text that replaces other text its style, and the CSP refuses that. */
async function rewrite(page: Page, text: string): Promise<void> {
  await page.getByRole('textbox', { name: /^Code of the script/ }).focus();
  for (const key of ['ControlOrMeta+a', 'Delete']) await page.keyboard.press(key);
  await page.keyboard.insertText(text);
}
async function test(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Test this step' }).click();
  const asks = page.getByRole('dialog', { name: 'Test step 1 Ask the shop' });
  await asks.getByRole('button', { name: /^Record/ }).click();
  await page.getByRole('option', { name: 'Autumn poster' }).click();
  await asks.getByRole('button', { name: 'Test with real data' }).click();
}
async function make(stage: Stage, address: string, port: number): Promise<{ id: string; revision: number }> {
  const { site: { ada, baseId, tables: { projects } } } = stage;
  await ada.send('POST', `/bases/${baseId}/secrets`, { name: 'SHOP_KEY', value: SECRET });
  await ada.send('PUT', `/bases/${baseId}/allowed-addresses`, { addresses: [{ host: '127.0.0.1', port }] });
  return await ada.send('POST', `/bases/${baseId}/automations`, { name: NAME, draft: { trigger: { type: 'recordCreated', tableId: projects.id }, steps: [
    { id: at('ask'), type: 'runScript', description: 'Ask the shop', code: code(address), secretNames: ['SHOP_KEY'], outputs: [{ name: 'price', type: 'number' }],
      inputs: { title: { k: 'ref', from: 'trigger', path: ['cells', stage.fieldId('Title')] } } },
    { id: at('write'), type: 'updateRecord', description: '', tableId: projects.id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [stage.fieldId('Budget')]: { k: 'ref', from: at('ask'), path: ['price'] } } },
  ] } });
}

export const scriptRuns: Flow = {
  name: 'a script really runs: a test shows what it writes without its secret, is stopped, shows the line of an error, and after publishing the price arrives', records: 5,
  async run(stage) {
    const { site: { ada, baseId, benId }, projectsApi } = stage;
    const asked: string[] = [];
    const shop = createServer((request, answer) => { asked.push(`${request.headers.authorization} ${request.url}`); answer.end('{"price":480}'); }).listen(0, '127.0.0.1');
    await new Promise((resolve) => { shop.once('listening', resolve); });
    try {
      const { port } = shop.address() as AddressInfo;
      const address = `http://127.0.0.1:${port}`;
      const { id } = await make(stage, address, port);
      const add = (title: string): Promise<unknown> => ada.send('POST', `${projectsApi}/records`, { records: [{ fields: { [stage.fieldId('Title')]: title } }] });
      await add('Autumn poster');
      const page = await stage.signIn('ada', `/${baseId}/automations/${id}`);
      await step(page, 'Ask the shop').click();
      await settings(page).getByRole('button', { name: 'Open the code' }).click();
      const view = page.getByRole('dialog', { name: '1 Ask the shop' });
      const lines = (): Promise<string[]> => view.getByRole('log').locator('p').allInnerTexts();

      await test(page);
      await view.getByText(/^Worked, /).waitFor();
      assert.deepEqual(await lines(), ['Price of Autumn poster 480', 'Warning Sent [secret SHOP_KEY]']);
      assert.deepEqual(asked, [`${SECRET} /price?of=Autumn%20poster`]);

      // What it writes comes while it runs, and "Stop" ends it at once.
      await rewrite(page, 'console.log(\'Waiting\');\nawait new Promise((resolve) => setTimeout(resolve, 60_000));\nconsole.log(\'Too late\');');
      await test(page);
      await until(lines, (now) => now.includes('Waiting'), 'The first line comes while the script still runs');
      await view.getByText('Running…').waitFor();
      const stopped = Date.now();
      await view.getByRole('button', { name: 'Stop' }).click();
      await view.getByRole('button', { name: 'Test this step' }).waitFor();
      assert(Date.now() - stopped < 5000, 'It ends at once');
      assert(!(await lines()).includes('Too late'));

      await rewrite(page, 'const table = base.getTable(\'Projects\');\ntable.getField(\'Bugdet\');');
      await test(page);
      await view.getByText(/^Failed after /).waitFor();
      await view.getByText('has no field "Bugdet". Did you mean "Budget"?').last().waitFor();
      assert.deepEqual(await view.locator('.cm-wrongLine').allInnerTexts(), ['table.getField(\'Bugdet\');']);

      await rewrite(page, code(address));
      await view.getByRole('button', { name: 'Close', exact: true }).click();
      await page.getByRole('button', { name: 'Publish and switch on' }).click();
      await until(async () => (await listed(stage, NAME))?.state, (now) => now === 'on', 'It is switched on');
      await add('Winter booklet');
      const budget = async (): Promise<unknown> => (await stage.records()).find(({ fields }) => fields[stage.fieldId('Title')] === 'Winter booklet')?.fields[stage.fieldId('Budget')];
      await until(budget, (now) => now === 480, 'The next step has written what the script found out');

      // Whoever may build automations but write no scripts sees the same window, only to read.
      await ada.send('PUT', `/bases/${baseId}/permissions`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, permission: 'automation.edit' });
      const ben = await stage.signIn('ben', `/${baseId}/automations/${id}`);
      await step(ben, 'Ask the shop').click();
      await settings(ben).getByRole('button', { name: 'Open the code' }).click();
      const reading = ben.getByRole('dialog', { name: '1 Ask the shop' });
      await reading.getByText('Only to read').waitFor();
      await ben.getByRole('textbox', { name: /^Code of the script/ }).click();
      await ben.keyboard.type('x');
      assert.equal(await reading.locator('.cm-line').first().innerText(), code(address).split('\n')[0]);
    } finally { shop.closeAllConnections(); shop.close(); }
  },
};
