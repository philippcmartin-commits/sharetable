import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const focus: Flow = {
  name: 'the focus goes back to what opened a window, to a new page, and never gets lost; menus say why something is not possible', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    await cell(page, 0, 0).waitFor();
    await focusComesBack(page);
    await reasons(page);
    await small(page);
  },
};
const focused = (page: Page): Promise<string> => page.evaluate('document.activeElement === document.body ? "nothing" : document.activeElement.getAttribute("aria-label") ?? document.activeElement.id + document.activeElement.textContent.slice(0, 40)');
export const isOn = (page: Page, what: string): Promise<string> => until(() => focused(page), (now) => now.includes(what), `The focus should be on "${what}"`);

/** Finding 21. */
async function focusComesBack(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading') });
  const opens = async (button: Locator, item: string, back: string): Promise<void> => {
    await button.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: item, exact: true }).click();
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await isOn(page, back);
  };
  await opens(page.getByRole('button', { name: 'New table' }), 'Empty table', 'New table');
  await opens(page.getByRole('button', { name: 'More about the table Clients' }), 'Change table', 'More about the table Clients');
  await opens(page.getByRole('button', { name: 'More about the base Productions' }), 'Name and time zone', 'More about the base Productions');
  // Another page has another place for the focus.
  await page.getByRole('link', { name: 'Trash' }).focus();
  await page.keyboard.press('Enter');
  await isOn(page, 'main');
  await page.goBack();
  await cell(page, 0, 0).waitFor();
}
/** Finding 33. */
async function reasons(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'More about the table Clients' }).click();
  const item = page.getByRole('menuitem', { name: 'Move up', exact: true });
  await item.getByText('It is the first one').waitFor();
  const about = await item.getAttribute('aria-describedby');
  assert.equal(await page.locator(`[id="${about}"]`).textContent(), 'It is the first one');
  await page.keyboard.press('Escape');
}
/** Finding 21 on a phone. */
async function small(page: Page): Promise<void> {
  await page.setViewportSize({ width: 390, height: 780 });
  const show = page.getByRole('button', { name: 'Show sidebar' });
  await show.click();
  await isOn(page, 'Workspaces and tables');
  await page.keyboard.press('Escape');
  await page.getByRole('navigation').waitFor({ state: 'detached' });
  await isOn(page, 'Show sidebar');
  await show.click();
  await page.getByRole('link', { name: 'Trash' }).click();
  await isOn(page, 'main');
  await show.click();
  await page.getByRole('link', { name: 'Clients' }).click();
  await isOn(page, 'main');
}
