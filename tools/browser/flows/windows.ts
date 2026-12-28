import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { cell, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { isOn } from './focus.ts';
import { isHeld } from './writing.ts';

export const windows: Flow = {
  name: 'windows stay until someone closes them, and messages lie above them', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    await cell(page, 0, 0).waitFor();
    await narrower(page);
    await pictures(stage, page);
    await messages(stage, page);
    await escape(stage, page);
  },
};
const press = async (page: Page, key: string, times: number): Promise<void> => { for (let time = 0; time < times; time += 1) await page.keyboard.press(key); };

/** Finding 5: the sidebar goes away in a narrow window, but nothing that was opened from it. */
async function narrower(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New table' }).click();
  await page.getByRole('menuitem', { name: 'Empty table' }).click();
  const name = page.getByRole('dialog').getByRole('textbox').first();
  await name.fill('Half a name');
  // Finding 25.
  assert.equal(await isHeld(page), true, 'The browser asks before it closes a page with a form that was filled in');
  await page.setViewportSize({ width: 640, height: 800 });
  await page.getByRole('navigation').waitFor({ state: 'detached' });
  assert.equal(await name.inputValue(), 'Half a name');
  await page.setViewportSize({ width: 1380, height: 860 });
  await page.getByRole('navigation').waitFor();
  assert.equal(await name.inputValue(), 'Half a name');
  await page.keyboard.press('Escape');
  await until(() => isHeld(page), (now) => now === false, 'Nothing is asked after the window was closed');
  // The grid turns into cards, and its dialog stays too.
  await page.getByRole('button', { name: 'Add a field' }).click();
  await name.fill('Half a field');
  await page.setViewportSize({ width: 640, height: 800 });
  await page.getByRole('button', { name: 'Show as columns', includeHidden: true }).waitFor({ state: 'attached' });
  assert.equal(await name.inputValue(), 'Half a field');
  await page.setViewportSize({ width: 1380, height: 860 });
  await page.keyboard.press('Escape');
}
/** Finding 29. */
async function pictures(stage: Stage, page: Page): Promise<void> {
  const [first] = await stage.records();
  await page.goto(`${stage.site.url}${stage.projects}/${first?.id}`);
  const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await panel(page).getByLabel('Add files').setInputFiles(['one.png', 'two.png'].map((name) => ({ name, mimeType: 'image/png', buffer: picture })));
  await panel(page).getByRole('button', { name: 'Open one.png' }).click();
  await panel(page).getByRole('button', { name: 'Open two.png' }).waitFor({ state: 'attached' });
  const viewer = page.getByRole('dialog', { name: 'one.png' });
  await viewer.waitFor();
  await press(page, '+', 2);
  await press(page, 'ArrowRight', 2);
  await viewer.waitFor();
  await until(() => viewer.getByRole('group', { name: 'File' }).evaluate((stage) => stage.scrollLeft), (left) => left >= 100, 'The arrow keys move the enlarged picture');
  await press(page, '-', 2);
  await page.keyboard.press('ArrowRight');
  await page.getByRole('dialog', { name: 'two.png' }).waitFor();
  await page.keyboard.press('Escape');
  await isOn(page, 'Open one.png');
}
/** Finding 22: with the link of an invite. */
async function messages(stage: Stage, page: Page): Promise<void> {
  await page.goto(`${stage.site.url}/admin/users`);
  await page.getByRole('button', { name: /Invite/ }).first().click();
  await page.getByRole('dialog').getByLabel('Email').fill('dora@example.com');
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  const message = page.locator('dialog').getByRole('region', { name: 'Messages' }).getByText('Copied.');
  await message.waitFor();
  const isOnTop = await message.evaluate((element) => { const { left, top } = element.getBoundingClientRect(); return element.ownerDocument.elementFromPoint(left + 3, top + 3) === element; });
  assert(isOnTop, 'The message lies under the window');
  await page.getByRole('button', { name: 'Close message' }).click();
  await message.waitFor({ state: 'detached' });
}
/** Finding 16: Chrome closes a window at the second Escape by itself. */
async function escape(stage: Stage, page: Page): Promise<void> {
  await page.goto(`${stage.site.url}/account`);
  await page.route('**/api/v1/me/totp', (route) => (route.request().method() === 'PUT' ? route.fulfill({ json: { recoveryCodes: ['aaaa-bbbb', 'cccc-dddd'] } }) : route.continue()));
  await page.getByRole('button', { name: 'Set up an authenticator app' }).click();
  await page.getByRole('textbox', { name: 'Code' }).fill('123456');
  await page.keyboard.press('Enter');
  const codes = page.getByRole('dialog', { name: 'Save your recovery codes' });
  await codes.waitFor();
  await press(page, 'Escape', 10);
  await codes.getByText('Tick that you saved them').waitFor();
  // Also when nothing has the focus.
  await page.evaluate('document.activeElement.blur()');
  await press(page, 'Escape', 10);
  await codes.getByText('aaaa-bbbb').waitFor();
  // And if the browser closes it all the same.
  await codes.evaluate((dialog) => { (dialog as unknown as { close: () => void }).close(); });
  await codes.getByText('aaaa-bbbb').waitFor();
  await codes.getByLabel('I have saved them').check();
  await page.keyboard.press('Escape');
  await codes.waitFor({ state: 'detached' });
}
