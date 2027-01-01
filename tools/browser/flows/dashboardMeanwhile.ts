import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { at, boxOf, carry, items, palette, rests } from '../dashboardItems.ts';
import type { Item, Spot } from '../dashboardItems.ts';
import { until } from '../stage.ts';
import type { Stage } from '../stage.ts';
import { isSaved, settingsOf } from './interfaceBuild.ts';

interface Draft { config: { items: (Item & { width: number })[] } }
const focused = (page: Page): Promise<string> => page.evaluate('document.activeElement.getAttribute("aria-label") || document.activeElement.innerText || ""');
/** What was chosen, dragged or named stays what is meant, whatever the server is slow with, undone or changed by somebody else meanwhile. */
export async function meanwhile(stage: Stage, page: Page): Promise<void> {
  const [, , baseId, interfaceId, pageId] = new URL(page.url()).pathname.split('/');
  const path = `/bases/${baseId}/interfaces/${interfaceId}/pages/${pageId}`;
  const read = async (): Promise<Draft['config']> => (await stage.site.ada.send<Draft>('GET', `${path}/draft`)).config;
  const sizes = async (): Promise<string> => (await read()).items.map(({ kind, title, width }) => `${title || kind} ${width}`).join();
  /** By somebody else. */
  const change = async (make: (items: Draft['config']['items']) => object[]): Promise<void> => { const config = await read(); await stage.site.ada.send('PATCH', path, { draft: { ...config, items: make(config.items) } }); };
  const item = (name: string): Locator => page.getByRole('main').getByRole('region', { name, exact: true });
  const handle = async (name: string): Promise<Spot> => at(await boxOf(page.getByRole('button', { name: `Move ${name}`, exact: true })));
  const lifted = page.locator('[data-lifted]');
  await page.setViewportSize({ width: 1600, height: 1300 });
  await change((items) => items.filter(({ kind, title }) => kind !== 'text' || title).map((one) => ({ ...one, width: 4 })));
  await until(() => items(page).count(), (now) => now === 6, 'The page is as it was before');
  assert.equal(await sizes(), 'Projects 4,Budget 4,Good to know 4,Projects by status 4,Budget by month 4,To plan 4');
  await isSaved(page);
  let last = '';
  await until(async () => { const [was, now] = [last, JSON.stringify(await boxOf(item('To plan')))]; last = now; return was === now; }, (now) => now, 'It has its size');

  // A key right after letting go means what was dragged, also before the server has answered. The focus goes along.
  let slowly = 1500;
  await page.route('**/pages/*', async (route) => { if (route.request().method() === 'PATCH') await new Promise((done) => { setTimeout(done, slowly); }); await route.continue(); });
  await carry(page, await handle('Projects'), at(await boxOf(item('Good to know')), 0.9));
  await page.mouse.up();
  await page.keyboard.press('Shift+ArrowRight');
  await until(sizes, (now) => now === 'Budget 4,Good to know 4,Projects 5,Projects by status 4,Budget by month 4,To plan 4', 'Only what was dragged is wider');
  await until(() => focused(page), (now) => now === 'Move Projects', 'The focus is on its handle');
  await isSaved(page);

  // An undo while something is held: it is still that which is let go, and beside the same.
  await page.getByRole('button', { name: 'Move Budget', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await until(sizes, (now) => now.startsWith('Good to know 4,Budget 4,Projects 5'), 'It has moved');
  await until(() => focused(page), (now) => now === 'Move Budget', 'The focus goes along with the keys too');
  await isSaved(page);
  await rests(page);
  await carry(page, await handle('Good to know'), at(await boxOf(item('To plan')), 0.9));
  await lifted.waitFor();
  await page.keyboard.press('ControlOrMeta+z');
  await page.mouse.up();
  await until(sizes, (now) => now === 'Budget 4,Projects 5,Projects by status 4,Budget by month 4,To plan 4,Good to know 4', 'What was held is the last one');
  await isSaved(page);
  slowly = 0;

  // Deleted with a key: the next one has the focus, and "Undo" goes away as soon as it would mean something else.
  const undo = page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Undo' });
  await page.getByRole('button', { name: 'Move Projects', exact: true }).focus();
  await page.keyboard.press('Delete');
  await until(() => focused(page), (now) => now === 'Move Projects by status', 'The focus is on the next handle');
  await undo.click();
  await until(() => focused(page), (now) => now === 'Move Projects', 'What is back has the focus');
  await page.keyboard.press('Delete');
  await undo.waitFor();
  await until(() => focused(page), (now) => now === 'Move Projects by status', 'The focus is on the next handle again');
  await page.keyboard.press('Shift+ArrowRight');
  await undo.waitFor({ state: 'detached' });
  await until(sizes, (now) => now === 'Budget 4,Projects by status 5,Budget by month 4,To plan 4,Good to know 4', 'The next one is wider');
  await isSaved(page);
  await item('Projects by status').getByRole('button', { name: 'Projects by status', exact: true }).click();
  await settingsOf(page).getByRole('button', { name: 'Delete' }).press('Enter');
  await until(() => focused(page), (now) => now === 'Page', 'The focus is on the heading of the settings');
  await until(sizes, (now) => now === 'Budget 4,Budget by month 4,To plan 4,Good to know 4', 'It is deleted');
  await isSaved(page);

  // The button was let go where the page didn't hear of it.
  await until(() => items(page).count(), (now) => now === 4, 'It is drawn');
  const [from, to] = [await handle('Budget'), at(await boxOf(item('To plan')))];
  const browser = await page.context().newCDPSession(page);
  await carry(page, from, to);
  await lifted.waitFor();
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: to.x - 9, y: to.y, button: 'none', buttons: 0 });
  await lifted.waitFor({ state: 'detached' });
  await page.mouse.up();
  await carry(page, from, to);
  await lifted.waitFor();
  await page.evaluate('window.dispatchEvent(new Event("blur"))');
  await lifted.waitFor({ state: 'detached' });
  await page.mouse.up();

  // Somebody else deletes the first one while the corner of another is held, and later adds one while the menu is open.
  await rests(page);
  const box = await boxOf(item('To plan'));
  await carry(page, { x: box.x + box.width - 5, y: box.y + box.height - 5 }, { x: box.x + box.width + 150, y: box.y + box.height - 5 });
  await until(async () => (await boxOf(item('To plan'))).width, (now) => now > box.width + 50, 'It is pulled');
  await change((items) => items.slice(1));
  await until(() => items(page).count(), (now) => now === 3, 'The first one is gone');
  await page.mouse.move(box.x + box.width + 90, box.y + box.height - 5);
  await page.mouse.up();
  await palette(page).getByRole('button', { name: 'Number' }).click();
  await page.getByRole('menuitem', { name: 'Projects' }).waitFor();
  await change((items) => [...items, { kind: 'text', title: 'Theirs', width: 6, height: 'low', text: 'x' }]);
  await until(() => items(page).count(), (now) => now === 4, 'Theirs is there');
  await page.getByRole('menuitem', { name: 'Projects' }).click();
  await until(sizes, (now) => now === 'Budget by month 4,To plan 4,Good to know 4,Theirs 6,Projects 3', 'Nothing was pulled, and the new one is the last');
}
