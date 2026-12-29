import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { isSaved, settingsOf } from './interfaceBuild.ts';

interface Item { title: string; width: number; height: string; kind: string }
const inFocus = (page: Page): Promise<string> => page.evaluate('document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || ""');
async function tabTo(page: Page, name: RegExp): Promise<void> {
  for (let presses = 0; presses < 80; presses += 1) { if (name.test(await inFocus(page))) return; await page.keyboard.press('Tab'); }
  throw new Error(`Tab never came to ${String(name)}, last to ${await inFocus(page)}`);
}
async function drag(page: Page, what: Locator, to: { x: number; y: number }): Promise<void> {
  const box = await what.boundingBox();
  assert(box, 'It can be seen');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}
export const interfaceEdits: Flow = {
  name: 'a dashboard with the mouse, an item of it with only the keyboard, undo, two people in one draft, and the order of interfaces', records: 20,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId } = site;
    const { interfaceId, pages: { numbers } } = await addDemoInterface(ada, new Client(site.url), site);
    const path = `/bases/${baseId}/interfaces/${interfaceId}/pages/${numbers}`;
    const items = async (): Promise<Item[]> => (await ada.send<{ config: { items: Item[] } }>('GET', `${path}/draft`)).config.items;
    const titles = async (): Promise<string> => (await items()).map(({ title }) => title).join();
    const BEFORE = 'Projects,Budget,Good to know,Projects by status,Budget by month,To plan';
    const published = (await ada.send<{ config: { items: Item[] } }>('GET', path)).config;
    const page = await stage.signIn('ada', `/i/${baseId}/${interfaceId}/${numbers}?build=1`, { width: 1280, height: 800 });
    const item = (name: string): Locator => page.getByRole('main').getByRole('region', { name, exact: true });
    await item('Budget').getByText('Sum of Budget').waitFor();

    // Beside the settings there is little room, and the lines are still those that readers get.
    const [first, third] = await Promise.all([item('Projects').boundingBox(), item('Good to know').boundingBox()]);
    assert.equal(first?.y, third?.y, 'Twelve columns, however narrow the middle is');

    // The mouse: the second one before the first, and a chart over the whole width.
    const start = await item('Projects').boundingBox();
    await drag(page, item('Budget').getByRole('button', { name: 'Move Budget' }), { x: (start?.x ?? 0) + 10, y: (start?.y ?? 0) + 40 });
    await until(titles, (now) => now === BEFORE.replace('Projects,Budget', 'Budget,Projects'), 'Dragging moves an item');
    const [chart, wide] = await Promise.all([item('Projects by status').boundingBox(), item('To plan').boundingBox()]);
    assert(chart && wide);
    await page.mouse.move(chart.x + chart.width - 6, chart.y + chart.height - 6);
    await page.mouse.down();
    await page.mouse.move(wide.x + wide.width - 6, chart.y + chart.height + 4, { steps: 6 });
    await page.mouse.up();
    await until(async () => (await items())[3], (now) => now?.width === 12 && now.height === 'medium', 'Pulling at the corner makes it wider');
    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+z');
    await until(titles, (now) => now === BEFORE, 'Two steps back');
    assert.equal((await items())[3]?.width, 6);

    // Only the keyboard: add something, name it, move it, change its size, delete it, and take that back.
    await isSaved(page);
    await page.locator('#page-settings').focus();
    await tabTo(page, /^Number$/);
    await page.keyboard.press('Enter');
    await until(() => page.getByRole('menuitem').count(), (now) => now === 2, 'It asks for the table');
    await page.keyboard.press('Enter');
    await until(titles, (now) => now === `${BEFORE},Projects`, 'The new item is the last one');
    await settingsOf(page).getByRole('heading', { name: 'Projects' }).waitFor();
    await page.locator('#page-settings').focus();
    await tabTo(page, /^All of them$|^Back to the settings of the page$/);
    // Its title is the first field of its settings.
    for (let presses = 0; presses < 4 && await page.evaluate('document.activeElement.tagName') !== 'INPUT'; presses += 1) await page.keyboard.press('Tab');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('All of them');
    await until(titles, (now) => now === `${BEFORE},All of them`, 'It has a name');
    await page.locator('#page-settings').focus();
    await tabTo(page, /^Move All of them$/);
    await page.keyboard.press('ArrowLeft');
    await until(titles, (now) => now === BEFORE.replace('To plan', 'All of them,To plan'), 'An arrow key moves it');
    await until(() => inFocus(page), (now) => now === 'Move All of them', 'The focus goes along');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Shift+ArrowRight');
    await until(async () => (await items())[4], (now) => now?.title === 'All of them' && now.width === 4, 'Shift and an arrow key make it wider');
    await page.keyboard.press('Shift+ArrowDown');
    await until(async () => (await items())[4]?.height, (now) => now === 'medium', 'And higher');
    await page.keyboard.press('Delete');
    await until(titles, (now) => now === BEFORE, 'Delete takes it away');
    await page.keyboard.press('ControlOrMeta+z');
    await until(async () => (await items())[4], (now) => now?.title === 'All of them' && now.width === 4, 'And Control and Z bring it back');
    assert.deepEqual((await ada.send<{ config: { items: Item[] } }>('GET', path)).config, published, 'Readers have what was published, all the time');

    // Somebody else is faster. Nothing is overwritten until it is clear what counts.
    await isSaved(page);
    const other = await stage.signIn('ada', `/i/${baseId}/${interfaceId}/${numbers}?build=1`);
    const about = (one: Page): Locator => settingsOf(one).getByLabel('Description');
    await page.getByRole('button', { name: 'Back to the settings of the page' }).or(settingsOf(page).getByRole('heading', { name: 'Page', exact: true })).first().click();
    await about(other).waitFor();
    await other.route('**/draft', async (route) => { await route.abort(); });
    await about(page).fill('From the first');
    const said = async (): Promise<string> => (await ada.send<{ config: { description: string } }>('GET', `${path}/draft`)).config.description;
    await until(said, (now) => now === 'From the first', 'The first one is saved');
    await about(other).fill('From the second');
    await other.unroute('**/draft');
    // While the news was lost the second window reads it only now, because its own change was refused.
    await until(async () => (await other.getByText('Somebody else has changed this page').count()) + (await other.getByRole('button', { name: 'Try again' }).count()), (now) => now > 0, 'The second window says it');
    const again = other.getByRole('button', { name: 'Try again' });
    if (await again.count() > 0) await again.click();
    await other.getByText('Somebody else has changed this page').waitFor();
    assert.equal(await said(), 'From the first', 'The second one overwrites nothing');
    await other.getByRole('button', { name: 'Take their version' }).click();
    await until(() => about(other).inputValue(), (now) => now === 'From the first', 'Theirs is shown');
    await other.locator('body').press('ControlOrMeta+z');
    await until(said, (now) => now === 'From the second', 'The own one is one step back');
    await until(() => about(page).inputValue(), (now) => now === 'From the second', 'The first window shows it by itself');

    // The order of the interfaces, in the sidebar of the base: with the menu, and with the mouse.
    await ada.send('POST', `/bases/${baseId}/interfaces`, { name: 'Second desk' });
    const order = async (): Promise<string> => (await ada.send<{ interfaces: { name: string }[] }>('GET', `/bases/${baseId}/interfaces`)).interfaces.map(({ name }) => name).join();
    await other.goto(new URL(`/${baseId}`, other.url()).href);
    const desks = other.getByRole('list', { name: 'Interfaces' });
    await desks.getByText('Second desk').hover();
    await desks.getByRole('button', { name: 'More about the interface Second desk' }).click();
    await other.getByRole('menuitem', { name: 'Move up' }).click();
    await until(order, (now) => now === 'Second desk,Production desk', 'The menu moves it up');
    await until(() => desks.getByRole('link').allInnerTexts(), (now) => now.join() === 'Second desk,Production desk', 'The sidebar follows');
    await desks.getByRole('link', { name: 'Second desk' }).dragTo(desks.getByRole('link', { name: 'Production desk' }), { targetPosition: { x: 20, y: 20 } });
    await until(order, (now) => now === 'Production desk,Second desk', 'The mouse moves it down again');
  },
};
