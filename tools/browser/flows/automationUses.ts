import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { settings } from './automation.ts';

interface Tables { tables: { id: string; views: { id: string; name: string }[] }[] }
export const automationUses: Flow = {
  name: 'who deletes a view, a field or a table hears which automation needs it, a new name says which script has the old one, and an automation that time alone would start says so', records: 5,
  async run(stage) {
    const { site: { ada, baseId, tables: { projects } } } = stage;
    const api = `/bases/${baseId}/tables/${projects.id}`;
    const config = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
    const needed = await ada.send<{ id: string }>('POST', `${api}/views`, { name: 'Needed', personal: false, config });
    await ada.send('POST', `${api}/views`, { name: 'Spare', personal: false, config });
    await ada.send('POST', `${api}/fields`, { name: 'Age', type: 'formula', options: { formula: 'NOW()', format: null } });
    const made = await ada.send<{ id: string; revision: number }>('POST', `/bases/${baseId}/automations`, { name: 'Greeting', draft: {
      trigger: { type: 'recordEntersView', tableId: projects.id, viewId: needed.id },
      steps: [{ id: 'stpUpdate00000000', type: 'updateRecord', description: '', tableId: projects.id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [stage.fieldId('Budget')]: { k: 'value', value: 5 } } }],
    } });
    await ada.send('POST', `/bases/${baseId}/automations/${made.id}/publish`, { ifRevision: made.revision, andSwitchOn: true });
    const views = async (): Promise<string[]> => (await ada.send<Tables>('GET', `/bases/${baseId}`)).tables.find(({ id }) => id === projects.id)?.views.map(({ name }) => name) ?? [];

    const page = await stage.signIn('ada', `/${baseId}/${projects.id}`);
    const dialog = page.getByRole('dialog');
    const warned = async (thing: string): Promise<void> => {
      await dialog.getByText('The automation “Greeting” uses this. It will fail or no longer start.').waitFor();
      assert.equal(await dialog.getByText('Nothing that you can see uses it.').count(), 0, `${thing}: nothing else says the opposite`);
    };
    await remove(page, 'More about the view Needed', 'Delete');
    await warned('View');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert((await views()).includes('Needed'), 'Cancel keeps the view');
    await remove(page, 'More about the view Spare', 'Delete');
    await until(views, (now) => !now.includes('Spare'), 'A view that nothing needs goes at once');
    assert.equal(await dialog.count(), 0);
    await remove(page, 'More about the view Needed', 'Delete');
    await dialog.getByRole('button', { name: 'Delete view' }).click();
    await until(views, (now) => !now.includes('Needed'), 'The view is deleted after the question');

    await page.getByRole('columnheader', { name: 'Budget' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete field' }).click();
    await warned('Field');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await remove(page, 'More about the table Projects', 'Delete table');
    await warned('Table');
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // A script names fields and tables in quotes. The server only knows after the change, so it is said then.
    const script = await ada.send('POST', `/bases/${baseId}/automations`, { name: 'Report', draft: { trigger: { type: 'recordCreated', tableId: projects.id }, steps: [{ id: 'stpScript00000000', type: 'runScript',
      description: '', code: "base.getTable('Projects').getField('Budget')", inputs: {}, secretNames: [], outputs: [] }] } });
    await ada.send('POST', `/bases/${baseId}/automations/${script.id}/publish`, { andSwitchOn: true });
    await page.getByRole('columnheader', { name: 'Budget' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Change field' }).click();
    await dialog.getByLabel('Name', { exact: true }).fill('Money');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.getByText('“Report” may use this: the old name stands in a script.').waitFor();
    await dialog.getByRole('button', { name: 'Understood' }).click();
    await remove(page, 'More about the table Projects', 'Change table');
    await dialog.getByLabel('Name', { exact: true }).fill('Orders');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.getByText('“Report” may use this: the old name stands in a script.').waitFor();
    await page.keyboard.press('Escape');

    const often = await ada.send<{ id: string }>('POST', `/bases/${baseId}/automations`, { name: 'Often', draft: { trigger: { type: 'recordUpdated', tableId: projects.id, viewId: null, fieldIds: 'all' }, steps: [] } });
    await page.goto(`${stage.site.url}/${baseId}/automations/${often.id}`);
    await page.locator('[data-card]').first().click();
    const warning = settings(page).getByText('this can start every five minutes');
    assert.match(await warning.innerText(), /^"Age" changes with the time/);
    await settings(page).getByLabel('Which changes count').selectOption({ label: 'Only certain fields' });
    await warning.waitFor({ state: 'detached' });
  },
};
async function remove(page: Page, menu: string, item: string): Promise<void> {
  const button = page.getByRole('button', { name: menu, exact: true });
  await button.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
