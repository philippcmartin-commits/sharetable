import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { group, isSaved, publish } from './interfaceBuild.ts';

export const pageButtons: Flow = {
  name: 'buttons of a page open an address for each record and another page with the record, in the list and in the record', records: 6,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, url } = site;
    const demo = await addDemoInterface(ada, new Client(url), site);
    const at = `/i/${baseId}/${demo.interfaceId}/${demo.pages.projects}`;
    const page = await stage.signIn('ada', `${at}?build=1`);
    const buttons = await group(page, 'Buttons');
    await buttons.getByRole('button', { name: 'Add a button' }).click();
    const first = buttons.getByRole('region', { name: 'Button 1' });
    await first.getByLabel('Text on the button').fill('Look');
    const formula = first.getByLabel('Formula', { exact: true });
    await formula.fill(`"${url}/health?at=" & ENCODE_URL_COMPONENT({Budgett})`);
    await first.getByText(/There is no field with this name/).waitFor();
    // A field that the page doesn't show is taken into its list by itself, and publishing says so.
    await formula.fill(`"${url}/health?at=" & {budget}`);
    await first.getByText(/There is no field with this name/).waitFor({ state: 'detached' });
    await buttons.getByRole('button', { name: 'Add a button' }).click();
    const second = buttons.getByRole('region', { name: 'Button 2' });
    await second.getByLabel('Text on the button').fill('Whole project');
    await second.getByLabel('A click').selectOption({ label: 'opens a page of this interface, or a form' });
    await second.getByLabel('Opens').selectOption({ label: 'Project' });
    await isSaved(page);
    const said = await publish(page);
    for (const line of ['With “Look” they open an address that is worked out for each record.', 'Budget isn\'t shown, but it is used for the address of a button.']) assert(said.includes(line), `Publishing says "${line}", not only: ${said}`);

    const reader = await stage.signIn('cem', at);
    const look = reader.getByRole('link', { name: 'Look' });
    await look.first().waitFor();
    const [tab] = await Promise.all([reader.context().waitForEvent('page'), look.first().click()]);
    await tab.waitForURL(/health\?at=\d+/);
    assert.deepEqual(await tab.evaluate('[window.opener === null, document.referrer]'), [true, ''], 'The new tab knows nothing of ours');
    await tab.close();
    const title = await cell(reader, 1, 0).innerText();
    await reader.getByRole('link', { name: 'Whole project' }).nth(1).click();
    await until(() => Promise.resolve(reader.url()), (now) => now.includes(demo.pages.project), 'The other page is open');
    await reader.getByRole('heading', { name: title }).or(reader.getByRole('textbox', { name: 'Title' })).first().waitFor();
    await reader.goBack();
    await look.first().waitFor();
    // With the keyboard, where the cell has the focus and not the button.
    await cell(reader, 0, 0).click();
    await reader.keyboard.press('End');
    await reader.keyboard.press('Enter');
    await until(() => Promise.resolve(reader.url()), (now) => now.includes(demo.pages.project), 'Enter opens it too');
  },
};
