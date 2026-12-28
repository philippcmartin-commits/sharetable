import assert from 'node:assert/strict';
import { panel, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const buttons: Flow = {
  name: 'a button gets its automation and works in the grid, with the keyboard, in the record and on a card', records: 5,
  async run(stage) {
    const { site: { ada, baseId, tables: { clients } } } = stage;
    const { fields } = await ada.send<{ fields: { id: string; name: string }[] }>('GET', `/bases/${baseId}`)
      .then((base) => (base as unknown as { tables: { id: string; fields: { id: string; name: string }[] }[] }).tables.find(({ id }) => id === clients.id) ?? { fields: [] });
    const city = fields.find(({ name }) => name === 'City')?.id;
    assert(city);
    const api = `/bases/${baseId}/tables/${clients.id}`;
    const made = await ada.send<{ id: string; revision: number }>('POST', `/bases/${baseId}/automations`, { name: 'Move to Oslo', draft: {
      trigger: { type: 'buttonClicked', tableId: clients.id },
      steps: [{ id: 'stpUpdate00000000', type: 'updateRecord', tableId: clients.id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [city]: { k: 'value', value: 'Moved' } } }],
    } });
    await ada.send('POST', `/bases/${baseId}/automations/${made.id}/publish`, { ifRevision: made.revision, andSwitchOn: true });
    const cityOf = async (at: number): Promise<unknown> => (await ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `${api}/records/query`, {})).records[at]?.fields[city];

    const page = await stage.signIn('ada', `/${baseId}/${clients.id}`);
    await page.getByRole('columnheader', { name: 'City' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Insert to the right', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Name').fill('Move');
    await dialog.getByRole('button', { name: /^Type/ }).or(dialog.getByRole('combobox')).first().click();
    await page.keyboard.type('button');
    await page.keyboard.press('Enter');
    await dialog.getByLabel('Text on the button').fill('To Oslo');
    await dialog.getByLabel('Starts').selectOption({ label: 'Move to Oslo' });
    await dialog.getByRole('button', { name: 'Create field' }).click();

    const inRow = (row: number) => page.locator(`#cell-${row}-2`).getByRole('button');
    await until(() => inRow(0).innerText(), (now) => now === 'To Oslo', 'The button is there');
    await inRow(0).click();
    await until(() => inRow(0).innerText(), (now) => now === 'Done', 'The button says that it worked');
    assert.deepEqual([await cityOf(0), await cityOf(1) === 'Moved'], ['Moved', false], 'Only this record was changed');
    await until(() => inRow(0).innerText(), (now) => now === 'To Oslo', 'After a moment it is the button again');

    await page.locator('#cell-1-1').click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await until(() => cityOf(1), (now) => now === 'Moved', 'Enter clicks the button of the chosen cell');

    await page.locator('#cell-2-0').click();
    await page.keyboard.press('Space');
    await panel(page).getByRole('button', { name: 'To Oslo' }).click();
    await until(() => cityOf(2), (now) => now === 'Moved', 'It works in the record');
    // Twice at once: the second click is refused, whichever window it comes from.
    const recordId = (await ada.send<{ records: { id: string }[] }>('POST', `${api}/records/query`, {})).records[3]?.id;
    const fieldId = (await ada.send<{ tables: { id: string; fields: { id: string; name: string }[] }[] }>('GET', `/bases/${baseId}`)).tables.find(({ id }) => id === clients.id)?.fields.find(({ name }) => name === 'Move')?.id;
    await page.keyboard.press('Escape');
    await ada.send('POST', `${api}/records/${recordId ?? ''}/clicks`, { fieldId });
    await inRow(3).click();
    await until(() => inRow(3).innerText(), (now) => now === 'Already running', 'It says that the click before still counts');

    const view = await ada.send<{ id: string }>('POST', `${api}/views`, { name: 'Cards', personal: false, config: { type: 'gallery', filter: null, sort: [], fields: [], color: null, coverFieldId: null } });
    await page.goto(`${stage.site.url}/${baseId}/${clients.id}/${view.id}`);
    const card = page.getByRole('article').nth(4);
    await card.getByRole('button', { name: 'To Oslo' }).click();
    await until(() => cityOf(4), (now) => now === 'Moved', 'It works on a card');
    assert.equal(await panel(page).count(), 0, 'The click on the button doesn\'t open the record');

    await ada.send('POST', `/bases/${baseId}/automations/${made.id}/state`, { on: false });
    await page.getByRole('article').nth(5).getByRole('button', { name: 'To Oslo' }).click();
    await page.getByText('The automation of this button is switched off').waitFor();
  },
};
