import assert from 'node:assert/strict';
import { join } from 'node:path';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const jumping: Flow = {
  name: 'Ctrl+K leads to any table and interface one may open and to no other, and the start page knows what was opened last', records: 20,
  async run(stage) {
    const { ada, workspaceId } = stage.site;
    const bases = await Promise.all(['Hiring', 'Travel', 'Invoices', 'Library'].map(async (name) => {
      const { id } = await ada.send<{ id: string }>('POST', `/workspaces/${workspaceId}/bases`, { name, timeZone: 'UTC' });
      await ada.send('POST', `/bases/${id}/tables`, { name: `${name} list`, fields: [{ name: 'Name', type: 'text', options: {} }] });
      await ada.send('POST', `/bases/${id}/interfaces`, { name: `${name} at a glance`, description: '' });
      return id;
    }));
    const picture = async (name: string): Promise<void> => { const folder = process.env['TOASTABLE_PICTURES']; if (folder) await page.screenshot({ path: join(folder, `${name}.png`) }); };
    const page = await stage.signIn('ada');
    assert.equal(await page.getByRole('region', { name: 'Opened last' }).count(), 0);
    const hues = await page.locator('main li [data-mark]').evaluateAll((all) => all.map((one) => one.getAttribute('data-hue')));
    assert.equal(new Set(hues).size, 5, `Five bases have five colours: ${hues.join(', ')}`);

    const window = page.getByRole('dialog', { name: 'Jump to' });
    const choices = window.getByRole('option');
    const jump = async (text: string, first: string): Promise<void> => {
      await page.keyboard.press('Control+k');
      await window.getByRole('combobox').fill(text);
      await until(() => choices.first().innerText(), (shown) => shown.includes(first), `“${text}” finds ${first}`);
    };
    await jump('invo list', 'Invoices list');
    await page.keyboard.press('Enter');
    await page.waitForURL(`**/${bases[2]}/tbl*`);
    await jump('glance tra', 'Travel at a glance');
    await page.keyboard.press('Enter');
    await page.waitForURL(`**/i/${bases[1]}/**`);
    await jump('projects', 'Projects');
    await choices.first().click();
    await page.waitForURL(`**${stage.projects}*`);
    await cell(page, 0, 0).waitFor();

    // Without letters: the last ones, without the one that is open.
    await page.getByRole('button', { name: 'Jump to' }).click();
    await until(() => choices.allInnerTexts(), (all) => (all[0] ?? '').includes('Travel at a glance') && (all[1] ?? '').includes('Invoices list'), 'The last ones are there');
    await picture('jump-open');
    await page.keyboard.press('ArrowDown');
    assert.equal(await choices.nth(1).getAttribute('aria-selected'), 'true');
    await window.getByRole('combobox').fill('nothing like it');
    await window.getByText('Nothing found').waitFor();
    await page.keyboard.press('Escape');
    await window.waitFor({ state: 'detached' });

    await cell(page, 1, 0).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Copy link' }).click();
    await page.getByText('Link copied').waitFor();
    const link = await page.evaluate<string>('navigator.clipboard.readText()');
    assert.match(link, new RegExp(`${stage.projects}/viw\\w+/rec\\w+$`));
    await page.goto(link);
    await page.getByRole('complementary', { name: 'Record' }).waitFor();

    await page.getByRole('link', { name: 'All workspaces' }).click();
    const last = page.getByRole('region', { name: 'Opened last' });
    await until(() => last.getByRole('link').allInnerTexts(), (all) => all.length === 3 && (all[0] ?? '').includes('Projects'), 'The start page has the last three');
    await picture('home');
    await page.emulateMedia({ colorScheme: 'dark' });
    await picture('home-dark');
    await page.setViewportSize({ width: 390, height: 780 });
    await picture('home-phone');
    await page.keyboard.press('Control+k');
    await window.getByText('Invoices list').first().waitFor();
    await picture('jump-phone');

    // Ben has one of the bases.
    const ben = await stage.signIn('ben');
    await ben.keyboard.press('Control+k');
    const his = ben.getByRole('dialog', { name: 'Jump to' });
    await his.getByRole('combobox').fill('projects');
    await his.getByRole('option').first().waitFor();
    await his.getByRole('combobox').fill('list');
    await until(() => his.getByRole('option').allInnerTexts(), (all) => !all.some((one) => /Invoices|Hiring|Travel|Library/.test(one)), 'Nothing of the other bases is named');
  },
};
