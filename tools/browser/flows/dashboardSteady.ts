import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { at, boxOf, carry, items, palette, rests } from '../dashboardItems.ts';
import { drag, field, handle as fieldHandle, label } from '../arrangedFields.ts';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { group, isSaved, settingsOf } from './interfaceBuild.ts';

interface Item { kind: string; title: string; width: number }
/** Items of one kind: when one of them goes, the page draws the next one with what the first had. That is where a key or the mouse could hit another one. */
const text = (title: string): Item => ({ kind: 'text', title, width: 4, height: 'low', text: 'x' }) as Item;

/** A dashboard with these items, open in the builder. */
async function openPage(stage: Stage, demo: Awaited<ReturnType<typeof addDemoInterface>>, all: readonly object[]) {
  const { site } = stage;
  const pageId = await demo.publish(`Steady ${all.length} ${Math.random()}`, { type: 'dashboard', description: '', items: all });
  const path = `/bases/${site.baseId}/interfaces/${demo.interfaceId}/pages/${pageId}`;
  const page = await stage.signIn('ada', `/i/${site.baseId}/${demo.interfaceId}/${pageId}?build=1`, { width: 1600, height: 1000 });
  const count = (expected: number): Promise<unknown> => until(() => items(page).count(), (now) => now === expected, `${expected} are drawn`);
  const read = async (): Promise<{ items: Item[] }> => (await site.ada.send<{ config: { items: Item[] } }>('GET', `${path}/draft`)).config;
  await count(all.length);
  await rests(page);
  return {
    page, count,
    have: (expected: string, what: string): Promise<unknown> => until(async () => (await read()).items.map(({ kind, title, width }) => `${title || kind} ${width}`).join(), (now) => now === expected, what),
    /** By somebody else. */ loseFirst: async (): Promise<void> => { const config = await read(); await site.ada.send('PATCH', path, { draft: { ...config, items: config.items.slice(1) } }); await count(config.items.length - 1); },
    focused: (expected: string, what: string): Promise<unknown> => until(() => page.evaluate('document.activeElement.getAttribute("aria-label") || document.activeElement.innerText || ""'), (now) => now === expected, what),
    handle: (name: string): Locator => page.getByRole('button', { name: `Move ${name}`, exact: true }),
    item: (name: string): Locator => page.getByRole('main').getByRole('region', { name, exact: true }),
  };
}
type Opened = Awaited<ReturnType<typeof openPage>>;

async function twins(stage: Stage, { page, count, have, focused }: Opened): Promise<void> {
  // From a tile of the empty page, which goes away with it.
  await page.getByRole('region', { name: 'Drag something here, or click it above' }).getByRole('button', { name: 'Text' }).press('Enter');
  await count(1);
  await focused('Move text', 'What was added has the focus');
  await isSaved(page);
  await palette(page).getByRole('button', { name: 'Text' }).click();
  await count(2);
  await isSaved(page);
  await settingsOf(page).getByLabel('Title', { exact: true }).click();
  await page.keyboard.type('Hello', { delay: 40 });
  await have('text 6,Hello 6', 'All letters are in the second one, although both said the same');
  await settingsOf(page).getByRole('button', { name: 'Duplicate' }).click();
  await settingsOf(page).getByRole('button', { name: 'Wider' }).click();
  await have('text 6,Hello 6,Hello 7', 'Only the copy is wider');
  await settingsOf(page).getByRole('heading', { name: 'Hello', exact: true }).waitFor();
  // The button that was pressed can't be pressed any more at the first place.
  for (const [place, next] of [[2, 'Earlier'], [1, 'Later']] as const) {
    await settingsOf(page).getByRole('button', { name: 'Earlier' }).press('Enter');
    await settingsOf(page).getByText(`Place ${place} of 3`).waitFor();
    await focused(next, 'The focus stays beside the place');
  }
  assert.deepEqual(stage.problems, []);
}

async function keys(stage: Stage, { page, have, loseFirst, focused, handle }: Opened): Promise<void> {
  await handle('B').focus();
  await loseFirst();
  await focused('Move B', 'The focus has gone along with B');
  await page.keyboard.press('Shift+ArrowRight');
  await have('B 5,C 4,D 4,E 4,F 4', 'The key was for B');
  await isSaved(page);
  await handle('D').focus();
  await page.keyboard.press('ArrowLeft');
  await have('B 5,D 4,C 4,E 4,F 4', 'D has moved');
  await isSaved(page);
  await page.keyboard.press('ControlOrMeta+z');
  await have('B 5,C 4,D 4,E 4,F 4', 'And is back');
  await isSaved(page);
  await focused('Move D', 'The focus too');

  // Whoever goes on to another one before the server has answered stays there.
  let slowly = 1200;
  await page.route('**/pages/*', async (route) => { if (route.request().method() === 'PATCH') await new Promise((done) => { setTimeout(done, slowly); }); await route.continue(); });
  await handle('B').focus();
  await page.keyboard.press('ArrowRight');
  await handle('E').focus();
  await have('C 4,B 5,D 4,E 4,F 4', 'B has moved');
  await isSaved(page);
  await rests(page);
  await focused('Move E', 'The focus is where somebody has put it');
  slowly = 0;
  await page.keyboard.press('Delete');
  await have('C 4,B 5,D 4,F 4', 'The key was for E');
  await focused('Move F', 'The next one has the focus');
  assert.deepEqual(stage.problems, []);
}

async function mouse(stage: Stage, { page, have, loseFirst, handle, item }: Opened): Promise<void> {
  // Pressed and not moved yet, and then it stands elsewhere: nothing is dragged, least of all what stands there now.
  const from = at(await boxOf(handle('B')));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await loseFirst();
  const to = at(await boxOf(items(page).last()), 0.9);
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await rests(page);
  assert.equal(await page.locator('[data-lifted]').count(), 0, 'Nothing is lifted');
  await page.mouse.up();
  await rests(page);

  // The corner is held, and the one below it is another.
  const box = await boxOf(item('C'));
  const corner = { x: box.x + box.width - 5, y: box.y + box.height - 5 };
  await carry(page, corner, { x: corner.x + 300, y: corner.y });
  await until(async () => (await boxOf(item('C'))).width, (now) => now > box.width + 50, 'It is pulled');
  await loseFirst();
  await until(async () => Math.round((await boxOf(item('D'))).width - box.width), (now) => now === 0, 'The next one isn\'t pulled in its place');
  await page.mouse.move(corner.x + 200, corner.y);
  await page.mouse.up();
  await handle('E').focus();
  await page.keyboard.press('Shift+ArrowRight');
  await have('C 4,D 4,E 5', 'No other one was moved or pulled');
  assert.deepEqual(stage.problems, []);
}

async function fields(stage: Stage, { page }: Opened): Promise<void> {
  await items(page).nth(1).getByRole('button', { name: 'Plan', exact: true }).click();
  await (await group(page, 'Fields')).getByRole('button', { name: 'Arrange them in a record' }).click();
  await panel(page).waitFor();
  await drag(page, label(page, 'Client'), { name: 'Title', x: 0.9, y: 0.5 });
  await isSaved(page);
  await rests(page);
  assert.equal(await field(page, 'Client').count(), 1, 'The record stays open, although the other list said the same');
  // A key that moves nothing is no change: the message stays, and one step back is the field.
  await fieldHandle(page, 'Client').focus();
  await page.keyboard.press('Delete');
  const undo = page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Undo' });
  await undo.waitFor();
  await isSaved(page);
  await fieldHandle(page, 'Title').focus();
  await page.keyboard.press('ArrowUp');
  await page.getByRole('button', { name: 'Undo hiding a field (Ctrl+Z)' }).waitFor();
  assert.equal(await undo.count(), 1, 'The message is still there');
  await page.keyboard.press('ControlOrMeta+z');
  await field(page, 'Client').waitFor();
  assert.deepEqual(stage.problems, []);
}

export const dashboardSteady: Flow = {
  name: 'on a dashboard each key and each pull hits what it was meant for, also among equal ones and while somebody else changes the page', records: 8,
  async run(stage) {
    const { site } = stage;
    const demo = await addDemoInterface(site.ada, new Client(site.url), site);
    const list = { kind: 'list', title: 'Plan', width: 6, height: 'medium', layout: { as: 'grid', group: [], rowHeight: 'short' }, source: demo.source([['Title'], ['Start'], ['Client']]) };
    const open = (...all: object[]): Promise<Opened> => openPage(stage, demo, all);
    await twins(stage, await open());
    await keys(stage, await open(...['A', 'B', 'C', 'D', 'E', 'F'].map(text)));
    await mouse(stage, await open(...['A', 'B', 'C', 'D', 'E'].map(text)));
    await fields(stage, await open(list, list));
  },
};
