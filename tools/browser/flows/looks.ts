import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { Client } from '../client.ts';
import { PEOPLE } from '../demoData.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA] = PEOPLE;
const WIDE = { width: 1380, height: 860 };
const PHONE = { width: 360, height: 740 };

export const looks: Flow = {
  name: 'a form gets a logo and colours and shows them by link on a wide and a narrow screen, and the navigation is hidden and comes back by keyboard', records: 40,
  async run(stage) {
    const { ada, baseId } = stage.site;
    const { id: viewId } = await ada.send<{ id: string }>('POST', `${stage.projectsApi}/views`, { name: 'Ideas', personal: false, config: form(stage) });
    const page = await stage.signIn('ada', `${stage.projects}/${viewId}`);
    await recordsToChoose(page);
    await giveLook(page);
    const address = await publish(page);
    await opened(stage, address, WIDE);
    await opened(stage, address, PHONE);

    const desk = await addDemoInterface(ada, new Client(stage.site.url), stage.site);
    const reader = await stage.signIn('cem');
    await hideNavigation(page, `${stage.site.url}/i/${baseId}/${desk.interfaceId}/${desk.pages.projects}`, reader);
    await onlyThisPage(page);
  },
};
const form = (stage: Stage): object => ({
  type: 'form', title: 'Tell us your idea', intro: '', thanks: 'We read it soon.', sendLabel: '', again: false, mayPrefill: false,
  fields: ['Title', 'Client'].map((name) => ({ fieldId: stage.fieldId(name), required: false, help: '', showIf: null, asked: true, linkChoices: null })),
});
/** The question itself says that something has to be decided. One click does it. */
async function recordsToChoose(page: Page): Promise<void> {
  const open = page.getByRole('group', { name: 'Which records may be chosen?' });
  await open.getByRole('button', { name: 'All records' }).click();
  await open.first().waitFor();
  assert(await page.getByRole('radio', { name: /^All records/ }).isChecked(), 'All records are not chosen');
  await page.getByText('By link, strangers can search and read the names of everything in Clients', { exact: false }).waitFor();
  await page.getByRole('combobox', { name: 'Shown beside the name' }).selectOption({ index: 1 });
  await page.getByRole('alert').getByRole('button', { name: /^Show / }).click();
}
/** A picture of 600 × 300 pixels, drawn in the browser. */
async function drawn(page: Page, colour: string): Promise<Buffer> {
  const text = await page.evaluate(`(() => { const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 300; const pen = canvas.getContext('2d'); pen.fillStyle = '${colour}'; pen.fillRect(0, 0, 600, 300);
    pen.fillStyle = '#ffffff'; pen.beginPath(); pen.arc(150, 150, 90, 0, 7); pen.fill(); return canvas.toDataURL('image/png').split(',')[1]; })()`);
  return Buffer.from(String(text), 'base64');
}
async function giveLook(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Title, texts and button' }).click();
  await page.getByRole('group', { name: 'Ready looks' }).getByRole('button', { name: 'Harbour' }).click();
  // Too pale for white text and for text on white.
  await page.getByRole('textbox', { name: 'Colour, as #rrggbb' }).fill('#ffd400');
  await page.getByText(/Text and buttons get a darker tone of this colour in the light/).waitFor();
  const logo = page.getByRole('group', { name: 'Logo', exact: true });
  await logo.locator('input[type=file]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') });
  await logo.getByRole('alert').getByText('PNG, JPEG, WebP or GIF').waitFor();
  await logo.locator('input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: await drawn(page, '#a8452c') });
  await logo.getByRole('button', { name: 'Take out: Logo' }).waitFor();
  const banner = page.getByRole('group', { name: 'Picture on top' });
  await banner.locator('input[type=file]').setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: await drawn(page, '#2f7d4f') });
  await banner.getByRole('button', { name: 'Take out: Picture on top' }).waitFor();
  await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor();
}
async function publish(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Links', exact: true }).click();
  await page.getByRole('button', { name: 'New link' }).click();
  const dialog = page.getByRole('dialog', { name: 'New link' });
  await dialog.getByText(/“Client” shows Clients with “/).waitFor();
  await dialog.getByLabel('Name').fill('Website');
  await dialog.getByRole('button', { name: 'Create link' }).click();
  const [password, ready] = [page.getByLabel('Password'), page.getByRole('dialog', { name: 'The link is ready' })];
  await password.or(ready).first().waitFor();
  if (await password.count() > 0) { await password.fill(ADA.password); await page.keyboard.press('Enter'); }
  return ready.getByLabel('Address of the form').inputValue();
}
async function opened(stage: Stage, address: string, size: typeof WIDE): Promise<void> {
  const page = await stage.page(size);
  const asked = new Set<string>();
  page.on('request', (request) => { const { pathname } = new URL(request.url()); if (pathname.startsWith('/api/')) asked.add(pathname); });
  await page.goto(address);
  await page.getByRole('heading', { name: 'Tell us your idea' }).waitFor();
  await until(() => page.evaluate('[...document.images].map((one) => one.complete && one.naturalWidth > 0).join()'), (now) => now === 'true,true', 'Two pictures belong to the form');
  assert.deepEqual([...asked].filter((path) => !path.startsWith('/api/v1/forms/')), [], 'The page asks for more than its form');
  const [ground, onIt] = String(await page.evaluate(`(() => { const { backgroundColor, color } = getComputedStyle([...document.querySelectorAll('button')].at(-1)); return backgroundColor + ';' + color; })()`)).split(';');
  assert.notEqual(ground, 'rgb(23, 97, 74)', 'The button has the colour of the app');
  assert.notEqual(ground, onIt);
  await fits(page);
  // Two clients with the same name can be told apart.
  await page.getByRole('button', { name: 'Client, change' }).click();
  await page.getByRole('combobox', { name: 'Search in Client' }).fill('harb');
  await page.getByRole('option').first().locator('small').waitFor();
}
async function hideNavigation(page: Page, address: string, reader: Page): Promise<void> {
  const pages = reader.getByRole('list', { name: 'Pages of Production desk' });
  await pages.waitFor();
  await page.goto(address);
  await page.getByRole('button', { name: 'Look and navigation' }).click();
  const dialog = page.getByRole('dialog', { name: 'Look and navigation' });
  const choose = async (navigation: string): Promise<void> => {
    await dialog.getByRole('combobox', { name: 'List of the pages' }).selectOption(navigation);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'hidden' });
  };
  await choose('hidden');
  await pages.waitFor({ state: 'detached' });
  // The links on its pages lead on, and whoever builds still has the list.
  await reader.getByRole('link', { name: 'Projects' }).first().click();
  await reader.getByRole('heading', { name: 'Projects' }).waitFor();
  await page.getByRole('list', { name: 'Pages of Production desk' }).waitFor();
  await page.getByRole('button', { name: 'Look and navigation' }).click();
  await choose('top');
  await reader.getByRole('main').getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Numbers' }).click();
  await reader.getByRole('heading', { name: 'Numbers' }).waitFor();
}
/** The sidebar by Ctrl+B, and everything around the page gone and back by Escape. */
async function onlyThisPage(page: Page): Promise<void> {
  const sidebar = page.locator('#sidebar');
  await page.locator('#main').focus();
  await page.keyboard.press('ControlOrMeta+b');
  await sidebar.waitFor({ state: 'detached' });
  await page.reload();
  await page.getByRole('button', { name: 'Show sidebar' }).waitFor();
  assert.equal(await sidebar.count(), 0, 'The sidebar is forgotten');
  await page.keyboard.press('ControlOrMeta+b');
  await sidebar.waitFor();
  await sidebar.getByRole('button', { name: ADA.name }).click();
  await page.getByRole('menuitem', { name: 'Only this page' }).click();
  await sidebar.waitFor({ state: 'detached' });
  assert(page.url().endsWith('?plain=1'));
  await page.reload();
  const back = page.getByRole('button', { name: 'Show everything' });
  await back.waitFor();
  assert.equal(await page.getByRole('navigation').count(), 0, 'There is still a navigation');
  await page.keyboard.press('Escape');
  await sidebar.waitFor();
  assert(!page.url().includes('plain'));
}
