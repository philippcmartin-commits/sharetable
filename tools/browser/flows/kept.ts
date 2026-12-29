import assert from 'node:assert/strict';
import type { Page, Route } from 'playwright-core';
import { cell, panel, shows, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const LIST = '**/records/list';
const RECORDS = '**/records';
/** Columns of the demo as they stand on the screen. */
const [TITLE, TAGS, BUDGET, HOURS] = [0, 2, 4, 5];

export const kept: Flow = {
  name: 'nothing typed goes to another cell or gets lost, and undo goes all the way', records: 130,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    await cell(page, 0, TITLE).waitFor();
    await rowsMove(stage, page);
    await columnsMove(stage, page);
    await leaving(stage, page);
    await onlyLooking(stage, page);
    await undoAllTheWay(stage, page);
    await undoInPieces(stage, page);
    await notSaved(stage, page);
  },
};
const valueOf = async (stage: Stage, id: string | undefined, name: string): Promise<unknown> => (await stage.site.ada.send<{ fields: Record<string, unknown> }>('GET', `${stage.projectsApi}/records/${id}`)).fields[stage.fieldId(name)];
const change = (stage: Stage, id: string | undefined, name: string, value: unknown): Promise<unknown> => stage.site.ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id, fields: { [stage.fieldId(name)]: value } }] });
const isSaved = (stage: Stage, id: string | undefined, name: string, value: unknown): Promise<unknown> => until(() => valueOf(stage, id, name), (now) => JSON.stringify(now) === JSON.stringify(value), `${name} should be ${JSON.stringify(value)}`);

/** Finding 1: a new list arrives in the middle of a word. */
async function rowsMove(stage: Stage, page: Page): Promise<void> {
  const [first, , , , edited, below] = await stage.records();
  const nextTitle = await valueOf(stage, below?.id, 'Title');
  const waiting: Route[] = [];
  let isHeld = true;
  await page.route(LIST, (route) => { if (isHeld) waiting.push(route); else void route.continue(); });
  await stage.site.ada.send('POST', `${stage.projectsApi}/records/delete`, { ids: [first?.id] });
  await until(() => Promise.resolve(waiting.length), (count) => count > 0, 'The list is fetched again after someone deletes a record');
  await cell(page, 4, TITLE).click();
  await page.keyboard.type('Here');
  isHeld = false;
  for (const route of waiting) await route.continue();
  await page.waitForTimeout(500);
  await page.keyboard.type(' it is');
  await page.keyboard.press('Enter');
  await isSaved(stage, edited?.id, 'Title', 'Here it is');
  assert.equal(await valueOf(stage, below?.id, 'Title'), nextTitle);
  await page.unroute(LIST);
  // And then the list does follow.
  await page.keyboard.press('ArrowDown');
  await shows(cell(page, 3, TITLE), 'Here it is');
}
/** The same for columns: someone puts another field in front while a number is typed. */
async function columnsMove(stage: Stage, page: Page): Promise<void> {
  const [record] = await stage.records();
  const budget = await valueOf(stage, record?.id, 'Budget');
  const base = await stage.site.ada.send<{ tables: { id: string; views: { id: string; name: string; personal: boolean; locked: boolean; config: { fields: unknown[] } }[] }[] }>('GET', `/bases/${stage.site.baseId}`);
  const view = base.tables.find(({ id }) => id === stage.site.tables.projects.id)?.views[0];
  assert(view);
  const { id, name, personal, locked, config } = view;
  const save = (fields: unknown[]): Promise<unknown> => stage.site.ada.send('PUT', `${stage.projectsApi}/views/${id}`, { name, personal, locked, config: { ...config, fields } });
  await cell(page, 0, HOURS).click();
  await page.keyboard.type('7');
  await save([{ fieldId: stage.fieldId('Status'), hidden: true }, ...config.fields.filter((one) => (one as { fieldId: string }).fieldId !== stage.fieldId('Status'))]);
  await until(() => page.getByRole('columnheader', { name: 'Status' }).count(), (count) => count === 0, 'The hidden column goes away');
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  await isSaved(stage, record?.id, 'Hours', 75);
  assert.equal(await valueOf(stage, record?.id, 'Budget'), budget);
  await save(config.fields);
  await page.getByRole('columnheader', { name: 'Status' }).waitFor();
}
/** Finding 8: whatever takes an editor off the screen, but Escape, has saved. */
async function leaving(stage: Stage, page: Page): Promise<void> {
  const [, one, two, three] = await stage.records();
  await cell(page, 1, TAGS).dblclick();
  const film = page.getByRole('option', { name: 'Film' });
  if (await film.getAttribute('aria-selected') === 'true') await page.getByRole('option', { name: 'Audio' }).click(); else await film.click();
  await cell(page, 6, HOURS).click();
  await until(() => valueOf(stage, one?.id, 'Tags'), (tags) => JSON.stringify(tags) !== JSON.stringify(one?.fields[stage.fieldId('Tags')] ?? null), 'Tags chosen in a list are saved by a click elsewhere');

  await cell(page, 2, TITLE).click();
  await page.keyboard.type('Then to another table');
  await page.getByRole('link', { name: 'Clients', exact: true }).click();
  await isSaved(stage, two?.id, 'Title', 'Then to another table');
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await cell(page, 3, TITLE).click();
  await page.keyboard.press('Space');
  await panel(page).getByLabel('Title', { exact: true }).last().fill('Then to the next record');
  await page.keyboard.press('Alt+ArrowDown');
  await isSaved(stage, three?.id, 'Title', 'Then to the next record');
  await page.keyboard.press('Escape');

  await cell(page, 3, TITLE).click();
  await page.keyboard.type('Given up');
  await page.keyboard.press('Escape');
  // Far away from the cell that is edited, and back.
  await cell(page, 5, TITLE).click();
  await page.keyboard.type('Scrolled');
  await page.getByRole('grid').evaluate((grid) => { grid.scrollTop = 3000; });
  await cell(page, 100, TITLE).waitFor();
  await page.keyboard.type(' away');
  await page.keyboard.press('Enter');
  await isSaved(stage, (await stage.records())[5]?.id, 'Title', 'Scrolled away');
  assert.equal(await valueOf(stage, three?.id, 'Title'), 'Then to the next record');
}
/** Someone who only looks into a cell never writes back what was there before. */
async function onlyLooking(stage: Stage, page: Page): Promise<void> {
  const record = (await stage.records())[6];
  await cell(page, 6, TITLE).dblclick();
  await cell(page, 6, TITLE).getByRole('textbox').waitFor();
  await change(stage, record?.id, 'Title', 'From Ben');
  await until(() => cell(page, 6, TITLE).getByRole('textbox').inputValue(), (now) => now === 'From Ben', 'The new value appears in the editor');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  assert.equal(await valueOf(stage, record?.id, 'Title'), 'From Ben');
  assert.equal(await page.getByRole('dialog').count(), 0);
}
/** Findings 4 and 7: the same cell several times, and another table in between. */
async function undoAllTheWay(stage: Stage, page: Page): Promise<void> {
  const record = (await stage.records())[8];
  const before = await valueOf(stage, record?.id, 'Title');
  for (const text of ['One', 'Two', 'Three']) {
    await cell(page, 8, TITLE).click();
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
    await isSaved(stage, record?.id, 'Title', text);
  }
  await page.getByRole('link', { name: 'Clients', exact: true }).click();
  await page.getByRole('columnheader', { name: 'City' }).waitFor();
  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await cell(page, 8, TITLE).click();
  for (const text of ['Two', 'One', before]) { await page.keyboard.press('ControlOrMeta+z'); await isSaved(stage, record?.id, 'Title', text); }
  for (const text of ['One', 'Two', 'Three']) { await page.keyboard.press('ControlOrMeta+y'); await isSaved(stage, record?.id, 'Title', text); }
}
/** Finding 5: the server fails in the middle of undo. */
async function undoInPieces(stage: Stage, page: Page): Promise<void> {
  const before = (await stage.records()).slice(0, 100).map(({ fields }) => fields[stage.fieldId('Budget')]);
  const budgets = async (): Promise<unknown[]> => (await stage.records()).slice(0, 100).map(({ fields }) => fields[stage.fieldId('Budget')]);
  await page.evaluate(`navigator.clipboard.writeText(${JSON.stringify(Array.from({ length: 100 }, (_, at) => `1.${String(at).padStart(3, '0')},25 €`).join('\n'))})`);
  await cell(page, 0, BUDGET).click();
  await page.keyboard.press('ControlOrMeta+v');
  await until(budgets, (now) => now[99] === 1099.25 && now[0] === 1000.25, 'A column of another program is read as it is written there');
  let patches = 0;
  await page.route(RECORDS, (route) => { if (route.request().method() === 'PATCH' && ++patches === 2) void route.abort(); else void route.continue(); });
  await page.keyboard.press('ControlOrMeta+z');
  await page.getByText('is only taken back for 50 of 100 records').waitFor();
  assert.deepEqual((await budgets()).map((now, at) => now === before[at]), before.map((_, at) => at < 50));
  await page.unroute(RECORDS);
  await page.keyboard.press('ControlOrMeta+z');
  await until(budgets, (now) => JSON.stringify(now) === JSON.stringify(before), 'The second undo takes the rest back');
}
/** Finding 11: the server can't be reached while something is saved. */
async function notSaved(stage: Stage, page: Page): Promise<void> {
  const record = (await stage.records())[9];
  await page.route(RECORDS, (route) => (route.request().method() === 'PATCH' ? route.abort() : route.continue()));
  await cell(page, 9, TITLE).click();
  await page.keyboard.type('Half an hour of writing');
  await page.keyboard.press('Enter');
  const notice = page.getByRole('alert').filter({ hasText: 'One value is not saved yet' });
  await notice.getByText('Half an hour of writing').waitFor();
  await page.getByRole('link', { name: 'Clients', exact: true }).click();
  await page.getByRole('columnheader', { name: 'City' }).waitFor();
  await page.unroute(RECORDS);
  await notice.getByRole('button', { name: 'Try again' }).click();
  await isSaved(stage, record?.id, 'Title', 'Half an hour of writing');
  await until(() => notice.count(), (count) => count === 0, 'Nothing waits any more');
}
