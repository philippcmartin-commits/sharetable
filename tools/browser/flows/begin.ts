import assert from 'node:assert/strict';
import { cell, shows } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const begin: Flow = {
  name: 'the first person sets up a new server and makes a base', records: 0,
  async run(stage) {
    const page = await stage.page();
    await page.goto(`${stage.site.url}/setup#${stage.site.setupCode}`);
    await page.getByLabel('Your name').fill('Cleo Marsh');
    await page.getByLabel('Email').fill('cleo@example.com');
    for (const field of await page.locator('input[type=password]').all()) await field.fill('nine slow trains at dusk');
    const looks = page.getByRole('checkbox', { name: 'Tell me when there is a newer version' });
    assert(await looks.isChecked(), 'Whoever begins is told of newer versions, unless they don’t want it');
    // No test asks the real GitHub.
    await looks.uncheck();
    await page.locator('button[type=submit]').click();
    // What comes there is in `firstSteps.ts`.
    await page.getByRole('heading', { name: 'First steps' }).waitFor();
    assert(!page.url().includes('#'), 'The setup code is still in the address');
    await page.getByRole('link', { name: 'Leave the first steps' }).click();
    await page.getByRole('heading', { name: 'Workspaces' }).waitFor();
    await page.getByRole('button', { name: 'New workspace' }).first().click();
    await page.getByRole('dialog').getByLabel('Name').fill('Garden');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'New base' }).first().click();
    await page.getByRole('dialog').getByLabel('Name').fill('Plants');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'This base has no tables yet' }).waitFor();
    // Nobody has written an extension yet: the dialog leads to where that is done, and goes away.
    await page.getByRole('button', { name: 'Add an extension' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Extensions' }).click();
    await page.getByRole('heading', { name: 'Extensions of Garden' }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0);
    await page.goBack();
    await page.getByRole('button', { name: 'Make the first table' }).click();
    await page.getByRole('menuitem', { name: 'Empty table' }).click();
    await page.getByRole('dialog').getByLabel('Name').fill('Beds');
    await page.keyboard.press('Enter');
    await page.getByRole('grid').waitFor();
    await page.getByRole('button', { name: 'New record' }).first().click();
    await cell(page, 0, 0).click();
    await page.keyboard.type('Roses');
    await page.keyboard.press('Enter');
    await shows(cell(page, 0, 0), 'Roses');
    await page.reload();
    await shows(cell(page, 0, 0), 'Roses');
  },
};
