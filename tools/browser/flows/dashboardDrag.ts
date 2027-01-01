import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { Client } from '../client.ts';
import { at, boxOf, carry, items, palette, rests } from '../dashboardItems.ts';
import type { Box, Item, Spot } from '../dashboardItems.ts';
import { PEOPLE } from '../demoData.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { meanwhile } from './dashboardMeanwhile.ts';
import { isSaved } from './interfaceBuild.ts';

const placeholder = (page: Page): Locator => page.locator('[data-placeholder]');
const blank = (page: Page): Locator => page.getByRole('region', { name: 'Drag something here, or click it above' });
const isIn = ({ x, y }: Spot, box: Box): boolean => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

async function emptyPage(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New page' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /^Empty page/ }).check({ force: true });
  await dialog.getByRole('button', { name: 'Create' }).click();
  await dialog.waitFor({ state: 'detached' });
  await blank(page).waitFor();
  // It is drawn smaller as soon as it is known how much room there is.
  let last = '';
  await until(async () => { const [was, now] = [last, JSON.stringify(await boxOf(blank(page)))]; last = now; return was === now; }, (now) => now, 'It has its size');
}
/** What the server has as the draft of the page that is open. */
const draftOf = (stage: Stage, page: Page) => async (): Promise<string> => {
  const [, , baseId, interfaceId, pageId] = new URL(page.url()).pathname.split('/');
  return (await stage.site.ada.send<{ config: { items: Item[] } }>('GET', `/bases/${baseId}/interfaces/${interfaceId}/pages/${pageId}/draft`)).config.items.map(({ kind, title }) => title || kind).join();
};

async function withMouse(stage: Stage, page: Page): Promise<void> {
  await emptyPage(page);
  const draft = draftOf(stage, page);
  const tool = async (name: string): Promise<Spot> => at(await boxOf(palette(page).getByRole('button', { name, exact: true })));
  const canvas = await boxOf(blank(page));

  // Onto an empty page. It asks for the table at the place, and without an answer nothing is there.
  await carry(page, await tool('Number'), at(canvas, 0.1, 0.1));
  await placeholder(page).waitFor();
  const seen = await boxOf(placeholder(page));
  assert(Math.abs(seen.x - canvas.x) < 3 && Math.abs(seen.y - canvas.y) < 3 && seen.width < canvas.width / 3, 'The placeholder is at the beginning, three columns wide');
  await page.mouse.up();
  await until(() => page.getByRole('menuitem').count(), (now) => now === 2, 'It asks for the table');
  assert.equal(await placeholder(page).innerText(), 'Number', 'The place is still shown');
  await page.keyboard.press('Escape');
  await placeholder(page).waitFor({ state: 'detached' });
  assert.equal(await draft(), '', 'Without an answer nothing is on the page');
  await carry(page, await tool('Number'), at(canvas, 0.1, 0.1));
  await page.mouse.up();
  await page.getByRole('menuitem', { name: 'Projects' }).click();
  await until(draft, (now) => now === 'Projects', 'The number is on the page');
  await items(page).waitFor();
  const [real] = [await boxOf(items(page))];
  for (const key of ['x', 'y', 'width', 'height'] as const) assert(Math.abs(real[key] - seen[key]) < 3, `The placeholder was as large as the item (${key}: ${seen[key]} and ${real[key]})`);

  // Beside it, at the right where there is room. A text needs no table.
  await isSaved(page);
  await carry(page, await tool('Text'), at(canvas, 0.95, 0.05));
  await placeholder(page).waitFor();
  const besideIt = await boxOf(placeholder(page));
  assert(besideIt.x > real.x + real.width && Math.abs(besideIt.y - real.y) < 3, 'It would stand beside the number');
  await page.mouse.up();
  await until(draft, (now) => now === 'Projects,text', 'The text is behind the number');
  await isSaved(page);

  // Between the two. The text makes room while the pointer is still down, and the page isn't changed yet.
  await until(() => items(page).count(), (now) => now === 2, 'Both are drawn');
  const text = items(page).nth(1);
  const before = await boxOf(text);
  await carry(page, await tool('Chart'), at(before, 0.4));
  await placeholder(page).waitFor();
  await rests(page);
  const between = await boxOf(placeholder(page));
  assert(isIn(at(before, 0.4), between), 'The placeholder is below the pointer, also on a page that is drawn smaller');
  assert((await boxOf(text)).y > before.y + 50, 'The text has moved aside');
  assert.equal(await draft(), 'Projects,text', 'Nothing is changed before it is let go');
  await page.keyboard.press('Escape');
  await placeholder(page).waitFor({ state: 'detached' });
  await rests(page);
  assert.deepEqual(await boxOf(text), before, 'Escape puts everything back');
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal(await page.getByRole('menuitem').count(), 0, 'Letting go after Escape is no click');
  await carry(page, await tool('Chart'), at(before, 0.4));
  await page.mouse.up();
  await page.getByRole('menuitem', { name: 'Projects' }).click();
  await until(draft, (now) => now === 'Projects,Projects by Status,text', 'The chart is between them');
  await page.keyboard.press('ControlOrMeta+z');
  await until(draft, (now) => now === 'Projects,text', 'One step back is the whole drop');
  await isSaved(page);

  // Beside the page nothing happens.
  await carry(page, await tool('List'), { x: 40, y: 500 });
  assert.equal(await placeholder(page).count(), 0, 'There is no place beside the page');
  await page.mouse.up();
  await page.waitForTimeout(200);
  assert.equal(await page.getByRole('menuitem').count(), 0);
  assert.equal(await draft(), 'Projects,text');
}

async function moving(stage: Stage, page: Page): Promise<void> {
  const draft = draftOf(stage, page);
  const BEFORE = 'Projects,Budget,Good to know,Projects by status,Budget by month,To plan';
  const item = (name: string): Locator => page.getByRole('main').getByRole('region', { name, exact: true });
  await item('Budget').getByText('Sum of Budget').waitFor();
  const title = async (name: string): Promise<Spot> => at(await boxOf(item(name).getByRole('heading', { name, exact: true }).first()), 0.3, 0.7);
  await page.evaluate('window.glides = 0; const real = Element.prototype.animate; Element.prototype.animate = function (...all) { window.glides += 1; return real.apply(this, all); }');

  // A click with a shaking hand chooses it and moves nothing.
  const first = await title('Projects');
  await carry(page, first, { x: first.x + 4, y: first.y + 2 });
  await page.mouse.up();
  await item('Projects').locator('button[aria-pressed="true"]').waitFor();
  assert.equal(await draft(), BEFORE);

  // By the title, over the others.
  const [budget, target] = [await boxOf(item('Budget')), at(await boxOf(item('Budget by month')), 0.25, 0.4)];
  await carry(page, await title('Projects'), target);
  await item('Projects').and(page.locator('[data-lifted]')).waitFor();
  await rests(page);
  assert((await boxOf(item('Budget'))).x < budget.x - 50, 'The next one has moved up');
  assert(isIn(target, await boxOf(item('Projects'))), 'Its frame is below the pointer');
  assert(await page.evaluate<number>('window.glides') > 0, 'The others glide');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await rests(page);
  assert.deepEqual(await boxOf(item('Budget')), budget, 'Escape puts everything back');
  assert.equal(await draft(), BEFORE);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate('window.glides = 0');
  await carry(page, await title('Projects'), target);
  await item('Projects').and(page.locator('[data-lifted]')).waitFor();
  assert.equal(await page.evaluate('window.glides'), 0, 'Nothing glides for whoever wants less movement');
  await page.mouse.up();
  await until(draft, (now) => now === 'Budget,Good to know,Projects by status,Projects,Budget by month,To plan', 'It stands between the two charts');
  await page.getByText(/^Projects: place \d of 6$/).waitFor({ state: 'attached' });
  await isSaved(page);
  await page.keyboard.press('ControlOrMeta+z');
  await until(draft, (now) => now === BEFORE, 'One step back');
  await isSaved(page);

  // At the lower edge the page scrolls by itself, and below everything is the last place.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1380, height: 560 });
  const scroller = page.getByRole('main').locator('div:has(> div > section[data-kind])');
  const edge = await boxOf(scroller);
  const way = (): Promise<number> => scroller.evaluate((one: { scrollTop: number }) => one.scrollTop);
  assert.equal(await way(), 0);
  await carry(page, at(await boxOf(palette(page).getByRole('button', { name: 'Text' }))), at(edge, 0.5, 0.995));
  await until(way, (now) => now > 100, 'The page scrolls');
  await until(async () => { const was = await way(); await page.waitForTimeout(150); return (await way()) - was; }, (now) => now === 0, 'To its end');
  await page.mouse.up();
  await until(draft, (now) => now === `${BEFORE},text`, 'It is the last one');
  if (size) await page.setViewportSize(size);
}

/** A finger. The browser decides itself whether it scrolls, as on a phone. */
async function withFinger(stage: Stage, path: string): Promise<void> {
  const page = await stage.page({ width: 390, height: 780 }, { hasTouch: true, isMobile: true });
  await page.goto(stage.site.url);
  await page.getByLabel('Email').fill(PEOPLE[0].email);
  await page.getByLabel('Password').fill(PEOPLE[0].password);
  await page.getByRole('button', { name: 'Sign in' }).tap();
  await page.getByRole('heading', { name: 'Workspaces' }).waitFor();
  await page.goto(`${stage.site.url}${path}`);
  const draft = draftOf(stage, page);
  const browser = await page.context().newCDPSession(page);
  const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', spot?: Spot): Promise<void> => { await browser.send('Input.dispatchTouchEvent', { type, touchPoints: spot ? [spot] : [] }); };
  const slide = async (from: Spot, to: Spot): Promise<void> => {
    for (let step = 1; step <= 8; step += 1) { await touch('touchMove', { x: from.x + (to.x - from.x) * step / 8, y: from.y + (to.y - from.y) * step / 8 }); await page.waitForTimeout(16); }
  };
  await until(() => items(page).count(), (now) => now === 2, 'What the mouse has made is there');
  await fits(page);
  assert.equal(await draft(), 'Projects,text');
  const [number, text] = [await boxOf(items(page).nth(0)), await boxOf(items(page).nth(1))];
  assert(text.y > number.y + number.height && text.width === number.width, 'Below each other');

  // From above the page, at once.
  const tool = at(await boxOf(palette(page).getByRole('button', { name: 'Text' })));
  await touch('touchStart', tool);
  await slide(tool, at(number));
  await placeholder(page).waitFor();
  assert.equal(Math.round((await boxOf(placeholder(page))).width), Math.round(number.width), 'Over the whole width');
  await touch('touchEnd');
  await until(draft, (now) => now === 'text,Projects,text', 'The finger puts it before the first one');
  await isSaved(page);

  // On a title it has to rest first. Before that it scrolls and lifts nothing.
  await until(() => items(page).count(), (now) => now === 3, 'All are drawn');
  const heading = at(await boxOf(items(page).nth(1).getByRole('heading').first()));
  const lifted = page.locator('[data-lifted]');
  await touch('touchStart', heading);
  await slide(heading, { x: heading.x, y: heading.y - 60 });
  assert.equal(await lifted.count(), 0, 'A finger that moves at once lifts nothing');
  await touch('touchEnd');
  await page.waitForTimeout(500);
  const again = at(await boxOf(items(page).nth(1).getByRole('heading').first()));
  const above = at(await boxOf(items(page).nth(0)), 0.5, 0.3);
  await touch('touchStart', again);
  await lifted.waitFor();
  await slide(again, above);
  await touch('touchEnd');
  await until(draft, (now) => now === 'Projects,text,text', 'After a rest it goes along');
  await fits(page);
}

export const dashboardDrag: Flow = {
  name: 'dragging onto an empty page, between and beside others, to another place, with Escape, undo, scrolling and a finger', records: 20,
  async run(stage) {
    const { site } = stage;
    const { interfaceId, pages: { numbers } } = await addDemoInterface(site.ada, new Client(site.url), site);
    const page = await stage.signIn('ada', `/i/${site.baseId}/${interfaceId}/${numbers}?build=1`);
    await moving(stage, page);
    await isSaved(page);
    await meanwhile(stage, page);
    await isSaved(page);
    await withMouse(stage, page);
    await isSaved(page);
    await withFinger(stage, new URL(page.url()).pathname + new URL(page.url()).search);
  },
};
