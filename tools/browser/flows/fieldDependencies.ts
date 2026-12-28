import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { BaseDescription } from '../../../packages/shared/src/index.ts';
import { PEOPLE } from '../demoData.ts';
import { fits, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

const open = async (page: Page, field: string): Promise<void> => {
  await page.getByRole('columnheader', { name: field }).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Show dependencies' }).click();
};
export const fieldDependencies: Flow = {
  name: 'what uses a field stands beside the table, leads there, goes on from field to field, follows changes and says nothing about what others keep to themselves', records: 5,
  async run(stage) {
    const { site: { ada, ben, baseId, tables: { clients } } } = stage;
    const config = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
    const byBudget = { ...config, sort: [{ fieldId: stage.fieldId('Budget'), direction: 'desc' }] };
    await ada.send('POST', `/bases/${baseId}/tables/${clients.id}/fields`, { name: 'Twice', type: 'formula', options: { formula: '{Total budget} * 2', format: null } });

    const page = await stage.signIn('ada', stage.projects);
    const panel = page.getByRole('complementary', { name: 'Dependencies' });
    const [usedBy, uses] = [panel.getByRole('region', { name: 'Used by', exact: true }), panel.getByRole('region', { name: 'Uses', exact: true })];
    await open(page, 'Budget');
    await panel.getByRole('heading', { name: 'Dependencies of "Budget"' }).waitFor();
    await usedBy.getByText('Shows its values').waitFor();
    assert.equal(await page.evaluate('document.activeElement?.tagName'), 'H2', 'The focus is in the list');
    await uses.getByText('It uses nothing that you can see.').waitFor();
    assert.equal(await panel.getByText('that you can’t see').count(), 0);

    // On from field to field, with the keyboard.
    const more = usedBy.getByRole('button', { name: 'What uses Total budget' });
    await more.focus();
    await page.keyboard.press('Enter');
    await usedBy.getByRole('link', { name: 'Twice' }).waitFor();
    assert.equal(await more.getAttribute('aria-expanded'), 'true');

    // What somebody else does shows up, and what is open stays open.
    await ada.send('POST', `${stage.projectsApi}/views`, { name: 'Expensive first', personal: false, config: byBudget });
    await usedBy.getByRole('link', { name: 'Expensive first' }).waitFor();
    await usedBy.getByText('Sorts by it').waitFor();
    await usedBy.getByRole('link', { name: 'Twice' }).waitFor();
    await ben.send('POST', '/session', { email: PEOPLE[1].email, password: PEOPLE[1].password });
    await ben.send('POST', `${stage.projectsApi}/views`, { name: 'For Ben alone', personal: true, config: byBudget });
    // Nobody else is told of it at that moment, only whoever opens the list.
    await panel.getByRole('button', { name: 'Close (Escape)' }).click();
    await open(page, 'Budget');
    // Nobody is told of it at that moment, only whoever opens the list.
    await panel.getByRole('button', { name: 'Close (Escape)' }).click();
    await open(page, 'Budget');
    await usedBy.getByText('Something that you can’t see uses it.').waitFor();
    assert.equal(await page.getByText('For Ben alone').count(), 0);

    await usedBy.getByRole('link', { name: 'Expensive first' }).click();
    await until(() => Promise.resolve(page.url()), (url) => url.includes('/viw'), 'The line leads to the view');
    await panel.getByRole('heading', { name: 'Dependencies of "Budget"' }).waitFor();
    await panel.getByRole('heading', { level: 2 }).click();
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'detached' });

    // A link and its other side make a circle.
    await open(page, 'Client');
    await usedBy.getByRole('button', { name: 'What uses Projects' }).click();
    await usedBy.getByText('This field stands further up already. The circle ends here.').first().waitFor();
    await panel.getByRole('button', { name: 'Close (Escape)' }).click();

    // From the dialogs, without losing what was entered.
    const [dialog, list] = [page.getByRole('dialog').first(), page.getByRole('dialog', { name: 'Dependencies of "Budget"' })];
    await page.getByRole('columnheader', { name: 'Budget' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Change field' }).click();
    await dialog.getByLabel('Name', { exact: true }).fill('Money');
    await dialog.getByRole('button', { name: 'Show dependencies' }).click();
    assert.equal(await list.getByRole('link', { name: 'Total budget' }).getAttribute('target'), '_blank');
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'detached' });
    assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Money');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('columnheader', { name: 'Budget' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete field' }).click();
    await dialog.getByText('“Total budget”').waitFor();
    await dialog.getByText('The view “Expensive first” uses this. Afterwards it shows something else.').waitFor();
    await dialog.getByRole('button', { name: 'Show dependencies' }).click();
    await list.getByRole('button', { name: 'Back' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    // Ben edits records and may not change fields. The entry is the same, and nothing is said about what others keep.
    await ada.send('POST', `${stage.projectsApi}/views`, { name: 'For Ada alone', personal: true, config: byBudget });
    const small = await stage.signIn('ben', stage.projects);
    await open(small, 'Budget');
    await small.getByRole('complementary', { name: 'Dependencies' }).waitFor();
    // On a phone it lies over the table.
    await small.setViewportSize({ width: 390, height: 780 });
    const sheet = small.getByRole('dialog', { name: 'Dependencies of "Budget"' });
    await sheet.getByRole('link', { name: 'For Ben alone' }).waitFor();
    assert.equal(await sheet.getByText('that you can’t see uses').count() + await sheet.getByText('For Ada alone').count(), 0);
    await fits(small);
    await sheet.getByRole('link', { name: 'Expensive first' }).click();
    await sheet.waitFor({ state: 'detached' });

    // Somebody deletes what is open in the list, and then the field itself.
    await open(page, 'Budget');
    await usedBy.getByRole('button', { name: 'What uses Total budget' }).click();
    await usedBy.getByRole('link', { name: 'Twice' }).waitFor();
    const { tables } = await ada.send<BaseDescription>('GET', `/bases/${baseId}`);
    const total = tables.flatMap((table) => table.fields).find(({ name }) => name === 'Total budget');
    await ada.send('DELETE', `/bases/${baseId}/tables/${clients.id}/fields/${total?.id}`);
    await usedBy.getByRole('link', { name: 'Total budget' }).waitFor({ state: 'detached' });
    await usedBy.getByRole('link', { name: 'Cost per hour' }).waitFor();
    await ada.send('DELETE', `${stage.projectsApi}/fields/${stage.fieldId('Budget')}`);
    await panel.waitFor({ state: 'detached' });
  },
};
