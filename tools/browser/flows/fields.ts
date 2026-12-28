import assert from 'node:assert/strict';
import type { BaseDescription, SnapshotSummary } from '../../../packages/shared/src/index.ts';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

interface Option { id: string; name: string; color: string }
export const fields: Flow = {
  name: 'two people change one field, and neither loses what the other did', records: 60,
  async run(stage) {
    const { ada: owner, baseId } = stage.site;
    const status = async () => {
      const { tables } = await owner.send<BaseDescription>('GET', `/bases/${baseId}`);
      const field = tables.flatMap((table) => table.fields).find(({ id }) => id === stage.fieldId('Status'));
      return { name: field?.name, options: (field?.options as { options: Option[] }).options };
    };
    const page = await stage.signIn('ada', stage.projects);
    const dialog = page.getByRole('dialog');
    const change = async (name: string): Promise<void> => {
      await page.getByRole('columnheader', { name }).first().click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Change field', exact: true }).click();
    };
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    await cell(page, 0, 0).waitFor();

    await change('Status');
    await dialog.getByRole('button', { name: 'Several at once' }).click();
    await dialog.getByLabel('One option per line').fill('Paused\nChecked');
    const { options } = await status();
    await owner.send('PATCH', `${stage.projectsApi}/fields/${stage.fieldId('Status')}`, { field: { name: 'State', type: 'singleSelect', options: { options: [...options, { id: 'selByOther0000001', name: 'Blocked', color: 'red' }] } } });
    await save.click();
    await dialog.getByText('Somebody else changed this field in the meantime').waitFor();
    assert(!(await status()).options.some(({ name }) => name === 'Paused'), 'Something was saved over the change of somebody else');
    await dialog.getByRole('button', { name: 'Show the newest state' }).click();
    await until(() => dialog.getByLabel('Name', { exact: true }).inputValue(), (now) => now === 'State', 'The newest name shows');
    await dialog.getByRole('button', { name: 'Remove Blocked' }).waitFor();
    await dialog.getByRole('button', { name: 'Several at once' }).click();
    await dialog.getByLabel('One option per line').fill('Paused');
    await save.click();
    await dialog.waitFor({ state: 'detached' });
    const now = await status();
    assert.deepEqual([now.name, now.options.map(({ name }) => name).slice(-2)], ['State', ['Blocked', 'Paused']]);

    // An option that records use goes only after the question.
    await change('State');
    await dialog.getByRole('button', { name: 'Remove Planned' }).click();
    await save.click();
    await dialog.getByRole('button', { name: 'Save anyway' }).waitFor();
    assert((await status()).options.some(({ name }) => name === 'Planned'));
    await dialog.getByRole('button', { name: 'Take a snapshot first' }).click();
    await dialog.getByText('The snapshot “Before changing State” is ready.').waitFor();
    const { snapshots } = await owner.send<{ snapshots: SnapshotSummary[] }>('GET', `/bases/${baseId}/snapshots`);
    assert.deepEqual(snapshots.map(({ name }) => name), ['Before changing State']);
    await dialog.getByRole('button', { name: 'Save anyway' }).click();
    await dialog.waitFor({ state: 'detached' });
    assert(!(await status()).options.some(({ name }) => name === 'Planned'));

    // A condition without a value holds up the field too.
    await cell(page, 0, 0).click();
    await page.keyboard.press('End');
    await change('Client city');
    await dialog.getByRole('button', { name: 'Condition', exact: true }).click();
    await save.click();
    await dialog.getByRole('alert').getByText('Enter a text.').waitFor();
    await page.keyboard.type('Oslo');
    await save.click();
    await dialog.waitFor({ state: 'detached' });
    const { tables } = await owner.send<BaseDescription>('GET', `/bases/${baseId}`);
    assert(JSON.stringify(tables.flatMap((table) => table.fields).find(({ name }) => name === 'Client city')?.options).includes('"value":"Oslo"'));
  },
};
