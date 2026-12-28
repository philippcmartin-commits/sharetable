import assert from 'node:assert/strict';
import { cell, shows, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

const CSV = 'Artikel;Preis;Datum\r\nStuhl;1.234,56;31.12.2025\r\n"Tisch ""Oslo""";99,90;1.2.2026\r\n';
export const structure: Flow = {
  name: 'a CSV file becomes a table, fields are made, deleted and brought back, tables get another order', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    const dialog = page.getByRole('dialog');
    const menuOf = async (field: string, item: string): Promise<void> => {
      await page.getByRole('columnheader', { name: field }).click({ button: 'right' });
      await page.getByRole('menuitem', { name: item, exact: true }).click();
    };
    await menuOf('Status', 'Insert to the right');
    await dialog.getByLabel('Name').fill('Double');
    await dialog.getByRole('button', { name: /^Type/ }).or(dialog.getByRole('combobox')).first().click();
    await page.keyboard.type('formula');
    await page.keyboard.press('Enter');
    const formula = dialog.locator('textarea').first();
    await formula.fill('{Budget} * TWICE(2)');
    await dialog.getByRole('button', { name: 'Create field' }).click();
    await dialog.getByText('There is no function TWICE (character 12)').waitFor();
    assert.equal(await page.evaluate('getSelection().toString()'), 'TWICE');
    await formula.fill('{Budget} * 2');
    await dialog.getByRole('button', { name: 'Create field' }).click();
    await page.getByRole('columnheader', { name: 'Double' }).waitFor();
    const [first] = await stage.records();
    await until(() => cell(page, 0, 2).innerText(), (now) => Number(now.replace(/[^\d.]/g, '')) === Number(first?.fields[stage.fieldId('Budget')]) * 2, 'The formula shows twice the budget');

    await menuOf('Budget', 'Delete field');
    await dialog.getByText('Double').waitFor();
    await dialog.getByRole('button', { name: 'Delete field' }).click();
    await page.getByRole('columnheader', { name: 'Budget' }).waitFor({ state: 'detached' });
    await page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Undo' }).click();
    await page.getByRole('columnheader', { name: 'Budget' }).waitFor();

    await page.getByRole('button', { name: /New table/ }).first().click();
    await page.getByRole('menuitem', { name: 'From a CSV file' }).click();
    await dialog.locator('input[type=file]').setInputFiles({ name: 'Lager.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await dialog.getByText('2 records were imported').waitFor();
    await dialog.getByRole('button', { name: 'Open the table' }).click();
    await shows(cell(page, 1, 0), 'Tisch "Oslo"');
    assert.deepEqual(await Promise.all([cell(page, 0, 1).innerText(), cell(page, 0, 2).innerText()]), ['1,234.56', '31 Dec 2025']);

    const tables = async (): Promise<string[]> => {
      const { tables: all } = await stage.site.ada.send<{ tables: { name: string }[] }>('GET', `/bases/${stage.site.baseId}`);
      return all.map(({ name }) => name);
    };
    const inOrder = (...names: string[]) => until(tables, (now) => now.join() === names.join(), `The tables are in the order ${names.join(', ')}`);
    await inOrder('Clients', 'Projects', 'Lager');
    await page.getByRole('link', { name: 'Lager' }).dragTo(page.getByRole('link', { name: 'Clients' }), { targetPosition: { x: 20, y: 3 } });
    await inOrder('Lager', 'Clients', 'Projects');
    await page.getByRole('button', { name: 'More about the table Clients' }).click();
    await page.getByRole('menuitem', { name: 'Move down' }).click();
    await inOrder('Lager', 'Projects', 'Clients');
  },
};
