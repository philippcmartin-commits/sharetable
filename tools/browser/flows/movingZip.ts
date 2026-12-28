import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { arrived, rowsOf, strangersOf, toChoices } from './moving.ts';

export const movingZip: Flow = {
  name: 'a base is downloaded as a ZIP file and moved in as another one', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    const foreign = strangersOf(stage, page);
    const file = await downloaded(page);
    await movedIn(stage, page, file);
    await narrow(stage, file);
    await withoutTheRight(stage);
    assert.deepEqual(foreign, []);
  },
};
async function toDialog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'More about the base Productions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Download as a ZIP file' }).click();
  await page.getByRole('dialog', { name: '"Productions" as a ZIP file' }).waitFor();
}
async function downloaded(page: Page): Promise<string> {
  await toDialog(page);
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Everybody who has the file can read everything in it.').waitFor();
  await dialog.getByRole('checkbox', { name: 'With attached files' }).uncheck();
  const [asked] = await Promise.all([page.waitForRequest((request) => request.method() === 'POST' && request.postData()?.includes('withFiles') === true), dialog.getByRole('button', { name: 'Make the ZIP file' }).click()]);
  assert.deepEqual(asked.postDataJSON(), { withFiles: false });
  await dialog.getByText('Ready.').waitFor();
  // It still waits when somebody comes back later.
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await toDialog(page);
  const download = page.waitForEvent('download');
  await dialog.getByRole('link', { name: 'Download the ZIP file' }).click();
  const done = await download;
  assert.match(done.suggestedFilename(), /\.zip$/);
  return done.path();
}
async function movedIn(stage: Stage, page: Page, file: string): Promise<void> {
  await page.goto(stage.site.url);
  await toChoices(page);
  await page.getByRole('link', { name: /^ZIP file of ShareTable/ }).click();
  const input = page.locator('#main input[type=file]');
  await input.setInputFiles({ name: 'notes.zip', mimeType: 'application/zip', buffer: Buffer.from('Name,City') });
  await page.getByText('This is not a ZIP file.').waitFor();
  await page.getByRole('button', { name: 'Take notes.zip off the list' }).click();
  await input.setInputFiles({ name: 'other.zip', mimeType: 'application/zip', buffer: Buffer.from('PK\u0003\u0004 but nothing that is a base') });
  await page.getByRole('alert').first().waitFor();
  await page.getByRole('button', { name: 'Take other.zip off the list' }).click();
  await input.setInputFiles(file);
  await page.getByText(/^The base “Productions”, written by ShareTable on /).waitFor();
  await page.getByRole('row', { name: /^Projects \d+ \d+ 60$/ }).waitFor();
  await page.reload();
  await page.getByRole('row', { name: /^Projects \d+ \d+ 60$/ }).waitFor();
  await page.getByRole('checkbox', { name: 'Match people with the accounts here' }).waitFor();
  await page.getByLabel('Name', { exact: true }).fill('Productions again');
  await page.keyboard.press('Enter');
  const base = await arrived(stage, page, 'Productions again');
  assert.notEqual(base.id, stage.site.baseId);
  const [there, here] = [await stage.records(), await rowsOf(stage, base, 'Projects')];
  assert.deepEqual(here.map(({ fields }) => fields['Title']), there.map(({ fields }) => fields[stage.fieldId('Title')]));
  const { imports } = await page.evaluate('({ imports: [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((key) => key.startsWith("import")) })') as { imports: string[] };
  assert.deepEqual(imports, [], 'A draft that became a base is forgotten');
}
async function narrow(stage: Stage, file: string): Promise<void> {
  const page = await stage.signIn('ada', '/', { width: 320, height: 640 });
  await toChoices(page);
  await page.getByRole('link', { name: /^ZIP file of ShareTable/ }).click();
  await page.locator('#main input[type=file]').setInputFiles(file);
  await page.getByRole('heading', { name: 'What is in it' }).waitFor();
  for (const scheme of ['light', 'dark'] as const) { await page.emulateMedia({ colorScheme: scheme }); await fits(page); }
  await page.getByRole('button', { name: 'Take another file' }).click();
  await page.getByLabel('Choose the ZIP file').waitFor();
  await page.goto(`${stage.site.url}${stage.projects}`);
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await toDialog(page);
  await fits(page);
}
/** Ben is an editor, who sees it and may not take it away as a whole. */
async function withoutTheRight(stage: Stage): Promise<void> {
  const page = await stage.signIn('ben', stage.projects);
  await page.getByRole('link', { name: 'Trash' }).waitFor();
  const menu = page.getByRole('button', { name: 'More about the base Productions', exact: true });
  await until(() => page.getByRole('link', { name: 'Projects' }).count(), (count) => count > 0, 'The base is open');
  if (await menu.count() > 0) { await menu.click(); assert.equal(await page.getByRole('menuitem', { name: 'Download as a ZIP file' }).count(), 0); }
}
