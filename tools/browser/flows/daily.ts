import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { cell, fits, shows, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

export const daily: Flow = {
  name: 'duplicating, a new record and a new option out of the cell, work with ticked rows, and a search as numbers are written in German', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    await duplicate(stage, page);
    await fromTheCell(stage, page);
    await ticked(page);
    await comments(stage, page);
    await addresses(stage, page);
    await newInSearch(stage);
    await onPhone(stage);
    await inGerman(stage);
    await whoMayOnlyRead(stage);
  },
};
const rows = (page: Page, count: number): Promise<unknown> => until(() => page.getByRole('grid').getAttribute('aria-rowcount'), (now) => now === String(count + 1), `The table has ${count} records`);

async function duplicate(stage: Stage, page: Page): Promise<void> {
  const title = await cell(page, 2, 0).innerText();
  await cell(page, 2, 0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate record' }).click();
  await rows(page, 61);
  await shows(cell(page, 60, 0), title);
  const copies = (await stage.records()).filter(({ fields }) => fields[stage.fieldId('Title')] === title);
  assert.equal(copies.length, 2);
  for (const name of ['Status', 'Budget', 'Client']) assert.deepEqual(copies[1]?.fields[stage.fieldId(name)], copies[0]?.fields[stage.fieldId(name)], name);
  await page.keyboard.press('ControlOrMeta+z');
  await rows(page, 60);
}
async function fromTheCell(stage: Stage, page: Page): Promise<void> {
  // The last record was in sight.
  await page.keyboard.press('ControlOrMeta+Home');
  await cell(page, 0, 3).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Nova Press');
  await page.getByRole('option', { name: 'Create Nova Press' }).waitFor();
  await page.keyboard.press('Enter');
  await page.getByText('Nova Press is a new record in Clients').waitFor();
  await shows(cell(page, 0, 3), 'Nova Press');
  const clients = `/bases/${stage.site.baseId}/tables/${stage.site.tables.clients.id}/records/query`;
  const made = async (): Promise<number> => (await stage.site.ada.send<{ records: unknown[] }>('POST', clients, { search: 'Nova Press' })).records.length;
  assert.equal(await made(), 1);
  // Record and link are one step.
  await page.keyboard.press('ControlOrMeta+z');
  await until(() => cell(page, 0, 3).innerText(), (text) => text !== 'Nova Press', 'The link is as before');
  // The record goes with a request of its own, after the link.
  await until(made, (count) => count === 0, 'The new record is gone too');

  await cell(page, 0, 1).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type('On hold');
  await page.getByRole('option', { name: 'Create On hold' }).waitFor();
  await page.keyboard.press('Enter');
  await shows(cell(page, 0, 1), 'On hold');
  // Ben may change records, but not fields.
  const ben = await stage.signIn('ben', stage.projects);
  await shows(cell(ben, 0, 1), 'On hold');
  await cell(ben, 1, 1).click();
  await ben.keyboard.press('Enter');
  await ben.keyboard.type('Frozen');
  await ben.getByText('There is no such option.').waitFor();
  assert.equal(await ben.getByRole('option', { name: 'Create Frozen' }).count(), 0);
}
async function ticked(page: Page): Promise<void> {
  const bar = page.getByRole('toolbar', { name: 'Chosen records' });
  const top = async (): Promise<number | undefined> => (await cell(page, 5, 0).boundingBox())?.y;
  const before = await top();
  await cell(page, 1, 0).click();
  await page.keyboard.press('Shift+Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+Space');
  await bar.getByText('2 chosen').waitFor();
  assert.equal(await top(), before, 'The rows are where they were');
  const titles = [await cell(page, 1, 0).innerText(), await cell(page, 3, 0).innerText()];
  await bar.getByRole('button', { name: 'Copy' }).click();
  await page.getByText('Copied 2 records').waitFor();
  const text = await page.evaluate<string>('navigator.clipboard.readText()');
  assert(text.startsWith(`${titles[0]}\t`) && text.includes(`\n${titles[1]}\t`), text);
  await bar.getByRole('button', { name: 'Duplicate' }).click();
  await rows(page, 62);
  await bar.waitFor({ state: 'detached' });
  await until(() => page.evaluate("document.activeElement.getAttribute('role')"), (role) => role === 'grid', 'The grid has the focus again');
  await shows(cell(page, 60, 0), titles[0] ?? '');
  await shows(cell(page, 61, 0), titles[1] ?? '');
  await page.keyboard.press('ControlOrMeta+z');
  await rows(page, 60);
  await page.keyboard.press('ControlOrMeta+Home');
  await cell(page, 1, 0).click();
  await page.keyboard.press('Shift+Space');
  await bar.getByRole('button', { name: 'All', exact: true }).click();
  await bar.getByText('60 chosen').waitFor();
  await bar.getByRole('button', { name: 'Take all ticks away' }).click();
  await bar.waitFor({ state: 'detached' });
  await page.keyboard.press('Shift+Space');
  await bar.getByRole('button', { name: 'Delete' }).click();
  await rows(page, 59);
  await page.keyboard.press('ControlOrMeta+z');
  await rows(page, 60);
}
async function comments(stage: Stage, page: Page): Promise<void> {
  await page.keyboard.press('ControlOrMeta+Home');
  const mark = page.locator('[data-comments]');
  assert.equal(await mark.count(), 0);
  const first = (await stage.records())[0]?.id ?? '';
  const path = `${stage.projectsApi}/records/${first}/comments`;
  await stage.site.ada.send('POST', path, { text: 'Is this the final title?' });
  await mark.getByText('1').waitFor();
  await stage.site.ada.send('POST', path, { text: 'I think it is.' });
  await mark.getByText('2').waitFor();
  await mark.click();
  await page.getByText('I think it is.').waitFor();
  await page.keyboard.press('Escape');
  await page.reload();
  await mark.getByText('2').waitFor();
}
async function addresses(stage: Stage, page: Page): Promise<void> {
  const { baseId, tables: { clients } } = stage.site;
  const add = (name: string, formula: string): Promise<unknown> => stage.site.ada.send('POST', `/bases/${baseId}/tables/${clients.id}/fields`, { name, type: 'formula', options: { formula } });
  await add('Map', '"https://example.com/map?q=" & {City}');
  await add('Trap', '"javascript:alert(1)//" & {City}');
  await page.getByRole('link', { name: 'Clients' }).click();
  const link = page.getByRole('row').nth(1).getByRole('link', { name: 'https://example.com/map?q=' });
  assert.match(await link.getAttribute('href') ?? '', /^https:\/\/example\.com\/map\?q=\w+$/);
  await cell(page, 0, 0).click();
  await page.keyboard.press('End');
  await page.getByRole('gridcell', { name: 'javascript:alert(1)' }).first().waitFor();
  assert.equal(await page.getByRole('link', { name: 'javascript' }).count(), 0);
}
/** What was just made stays there although the search doesn't find it, until another one is chosen. */
async function newInSearch(stage: Stage): Promise<void> {
  const page = await stage.signIn('ben', stage.projects);
  await page.getByRole('searchbox').fill('Lantern');
  await until(() => page.getByRole('grid').getAttribute('aria-rowcount'), (count) => Number(count) < 40, 'The search is done');
  const count = Number(await page.getByRole('grid').getAttribute('aria-rowcount')) - 1;
  await page.getByRole('button', { name: 'New record' }).first().click();
  await rows(page, count + 1);
  // Before the cell is open, Tab does nothing, and the text would stay in it.
  await page.locator('[data-editor]').first().waitFor();
  await page.keyboard.type('Something else');
  await page.keyboard.press('Tab');
  await shows(cell(page, count, 0), 'Something else');
  await cell(page, 0, 0).click();
  await rows(page, count);
}
async function inGerman(stage: Stage): Promise<void> {
  const [record] = (await stage.records()).filter(({ fields }) => Number(fields[stage.fieldId('Budget')]) > 1000 && fields[stage.fieldId('Start')]);
  assert(record);
  const { [stage.fieldId('Title')]: title, [stage.fieldId('Budget')]: budget, [stage.fieldId('Start')]: start } = record.fields;
  const page = await stage.signIn('ada', '/account');
  await page.locator('select:has(option[lang=de])').selectOption('de');
  await page.locator('html[lang=de]').waitFor();
  await page.goto(stage.site.url + stage.projects);
  const all = await page.getByRole('grid').getAttribute('aria-rowcount');
  const shown = `${Math.floor(Number(budget) / 1000)}.${(Number(budget) % 1000).toFixed(2).padStart(6, '0').replace('.', ',')}`;
  for (const text of [shown, Number(budget).toFixed(2), String(start).split('-').reverse().join('.')]) {
    await page.getByRole('searchbox').fill(text);
    await until(() => page.getByRole('grid').getAttribute('aria-rowcount'), (now) => now !== all && Number(now) > 1, `"${text}" is found`);
    await page.getByText(String(title), { exact: true }).first().waitFor();
    await page.getByRole('searchbox').fill('');
    await until(() => page.getByRole('grid').getAttribute('aria-rowcount'), (now) => now === all, 'All records are back');
  }
}
/** Nothing is shown that the server would refuse. */
async function whoMayOnlyRead(stage: Stage): Promise<void> {
  const { baseId, benId } = stage.site;
  await stage.site.ada.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, role: 'commenter' });
  const page = await stage.signIn('ben', stage.projects);
  await cell(page, 0, 0).click();
  await page.keyboard.press('Shift+Space');
  const buttons = page.getByRole('toolbar', { name: 'Chosen records' }).getByRole('button');
  await buttons.first().waitFor();
  assert.deepEqual(await Promise.all((await buttons.all()).map((one) => one.getAttribute('title'))), ['Choose all records', 'Copy 1 record', 'Take all ticks away']);
  assert.equal(await page.getByRole('button', { name: 'New record' }).count(), 0);
}
async function onPhone(stage: Stage): Promise<void> {
  const phone = await stage.signIn('ada', stage.projects, { width: 390, height: 780 });
  const settings = phone.getByRole('toolbar', { name: 'Settings of the view' });
  for (const name of ['Fields', 'Filter', 'Group', 'Sort', 'Colour', 'Height']) await settings.getByRole('button', { name, exact: true }).waitFor();
  await phone.getByRole('button', { name: 'New record' }).first().click();
  await phone.getByRole('heading', { level: 2 }).or(phone.getByRole('complementary')).first().waitFor();
  await fits(phone);
}
