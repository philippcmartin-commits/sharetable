import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { isHeld } from './writing.ts';

export const importing: Flow = {
  name: 'an import asks which part of a date is the day and what 52.520 means, says what is different, makes a table only once, and goes on whatever happens around it', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    await wrongKind(page);
    await dates(stage, page);
    await numbers(stage, page);
    await lostAnswer(stage, page);
    await intoATable(stage, page);
    await goesOn(stage, page);
  },
};
interface Table { id: string; name: string }
const tables = async (stage: Stage): Promise<Table[]> => (await stage.site.ada.send<{ tables: Table[] }>('GET', `/bases/${stage.site.baseId}`)).tables;
const rows = async (stage: Stage, name: string): Promise<unknown[][]> => {
  const table = (await tables(stage)).find((one) => one.name === name);
  if (!table) return [];
  const { records } = await stage.site.ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `/bases/${stage.site.baseId}/tables/${table.id}/records/query`, {});
  return records.map(({ fields }) => Object.values(fields));
};
const lines = (count: number): string => ['Name,Amount', ...Array.from({ length: count }, (_, at) => `Thing ${at},${at}`)].join('\n');
async function open(page: Page, name: string, csv: string): Promise<Locator> {
  await page.getByRole('button', { name: 'New table' }).click();
  await page.getByRole('menuitem', { name: 'From a CSV file' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import from a CSV file' });
  await dialog.locator('input[type=file]').setInputFiles({ name: `${name}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await dialog.getByLabel('Table name').waitFor();
  return dialog;
}
/** What is no text is refused, and the window stays open for the right file. */
async function wrongKind(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'New table' }).click();
  await page.getByRole('menuitem', { name: 'From a CSV file' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import from a CSV file' });
  await dialog.locator('input[type=file]').setInputFiles({ name: 'Projects.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\x03\x04[Content_Types].xml xl/workbook.xml', 'latin1') });
  await dialog.getByRole('alert').getByText('This is an Excel file').waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Import', exact: true }).count(), 0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
}
/** Finding 23. */
async function dates(stage: Stage, page: Page): Promise<void> {
  const dialog = await open(page, 'Days', 'Name,Unclear,Clear\nOne,01-02-2025,01-02-2025\nTwo,03/04/2025,12-31-2025');
  const order = dialog.getByLabel('Dates in Unclear');
  assert.equal(await order.inputValue(), 'day');
  assert.equal(await dialog.getByLabel('Dates in Clear').count(), 0);
  await dialog.getByText('2025-02-01').first().waitFor();
  await order.selectOption('Month first');
  await dialog.getByText('2025-03-04').waitFor();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByText('2 records were imported').waitFor();
  assert.deepEqual((await rows(stage, 'Days')).map((row) => row.slice(0, 3)), [['One', '2025-01-02', '2025-01-02'], ['Two', '2025-03-04', '2025-12-31']]);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
}
/** Nobody is asked about days in this table, but about its numbers, before anything is sent. What isn't as in the file is told at the end. */
async function numbers(stage: Stage, page: Page): Promise<void> {
  const dialog = await open(page, 'Places', 'Name;Lat;At\nOne;52.520;2026-01-02 10:00:00.123456\nTwo;48.137;2026-01-02 10:00:00\nThree;7;"2026-01-02 10:00:00');
  await dialog.getByText('ends inside a quoted cell that begins in line 4').waitFor();
  const start = dialog.getByRole('button', { name: 'Import', exact: true });
  assert.equal(await start.isDisabled(), true);
  await dialog.getByText('Say what the numbers in “Lat” mean.').waitFor();
  await dialog.getByLabel('Numbers in Lat').selectOption('Between 52 and 53');
  await start.click();
  await dialog.getByText('3 records were imported').waitFor();
  await dialog.getByText('Times are kept to the thousandth of a second').waitFor();
  assert.deepEqual((await rows(stage, 'Places')).slice(0, 2).map((row) => row.slice(0, 2)), [['One', 52.52], ['Two', 48.137]]);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
}
/** Finding 28: the server makes the table, but nobody hears of it. */
async function lostAnswer(stage: Stage, page: Page): Promise<void> {
  const lose = async (): Promise<void> => {
    await page.route('**/tables', async (route) => { if (route.request().method() === 'POST') { await route.fetch(); await route.abort(); } else await route.continue(); }, { times: 1 });
  };
  let dialog = await open(page, 'Once', lines(3));
  await lose();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByRole('alert').waitFor();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByText('3 records were imported').waitFor();
  assert.deepEqual((await tables(stage)).map(({ name }) => name), ['Clients', 'Projects', 'Days', 'Places', 'Once']);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  // And if nobody tries again.
  dialog = await open(page, 'Left', lines(3));
  await lose();
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByRole('alert').waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('region', { name: 'Messages' }).getByText('made the table "Left", without records').waitFor();
  await page.getByRole('link', { name: 'Left' }).waitFor();
}
/** The records that are there stay, and each column goes where the person says. */
async function intoATable(stage: Stage, page: Page): Promise<void> {
  await page.getByRole('button', { name: 'More about the table Places' }).click();
  await page.getByRole('menuitem', { name: 'Import a CSV file' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import from a CSV file' });
  await dialog.locator('input[type=file]').setInputFiles({ name: 'more.csv', mimeType: 'text/csv', buffer: Buffer.from('Width;Name;Remark\n48.137;Four;x\n52.520;Five;y') });
  await dialog.getByLabel('Table field for column 1').selectOption('Lat');
  assert.equal(await dialog.getByLabel('Table field for column 3').inputValue(), '');
  await dialog.getByLabel('Numbers in Width').selectOption('Between 48 and 49');
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await dialog.getByText('2 records were imported').waitFor();
  assert.deepEqual((await rows(stage, 'Places')).map((row) => row.slice(0, 2)), [['One', 52.52], ['Two', 48.137], ['Three', 7], ['Four', 48.137], ['Five', 52.52]]);
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
}
/** Findings 5, 16 and 25, while the rows are sent. */
async function goesOn(stage: Stage, page: Page): Promise<void> {
  const waiting: (() => void)[] = [];
  let isHeldUp = true;
  await page.route('**/records', async (route) => { if (isHeldUp) await new Promise<void>((resolve) => { waiting.push(resolve); }); await route.continue(); });
  const dialog = await open(page, 'Many', lines(700));
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
  await until(() => Promise.resolve(waiting.length), (count) => count > 0, 'The first rows are sent');
  assert.equal(await isHeld(page), true);
  await page.setViewportSize({ width: 640, height: 800 });
  await page.getByRole('navigation').waitFor({ state: 'detached' });
  for (let time = 0; time < 10; time += 1) await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Close the import?' }).getByRole('button', { name: 'Keep importing' }).click();
  isHeldUp = false;
  for (const go of waiting) go();
  await dialog.getByText('700 records were imported').waitFor();
  await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
  await until(() => isHeld(page), (now) => now === false, 'Nothing is asked after the end');
}
