import assert from 'node:assert/strict';
import type { BaseDescription } from '../../../packages/shared/src/index.ts';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const defaults: Flow = {
  name: 'a new record begins with the default values of its fields, unless its place says something else', records: 60,
  async run(stage) {
    const { ada: owner, baseId } = stage.site;
    const [status, hours, start, lead] = ['Status', 'Hours', 'Start', 'Lead'].map((name) => stage.fieldId(name)) as [string, string, string, string];
    const begins = async (id: string): Promise<unknown> => (await owner.send<BaseDescription>('GET', `/bases/${baseId}`)).tables.flatMap((table) => table.fields).find((field) => field.id === id)?.default;
    const newest = async () => (await owner.send<{ records: { fields: Record<string, any> }[] }>('POST', `${stage.projectsApi}/records/query`, { sort: [{ field: stage.fieldId('Number'), direction: 'desc' }] })).records[0]!.fields;
    const page = await stage.signIn('ada', stage.projects);
    const dialog = page.getByRole('dialog');
    const part = dialog.getByRole('region', { name: 'Default value' });
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    const change = async (name: string): Promise<void> => {
      await page.getByRole('columnheader', { name }).first().click({ button: 'right' });
      await page.getByRole('menuitem', { name: 'Change field', exact: true }).click();
      await part.waitFor();
    };
    const done = async (): Promise<void> => { await save.click(); await dialog.waitFor({ state: 'detached' }); };
    await cell(page, 0, 0).waitFor();

    // An option, only with the keyboard.
    await change('Status');
    await part.getByRole('button').first().focus();
    await page.keyboard.press('Enter');
    await page.getByRole('option', { name: 'Planned' }).waitFor();
    await page.keyboard.type('Plan');
    await page.keyboard.press('Enter');
    await part.getByRole('button', { name: /Planned/ }).waitFor();
    await done();

    // What can't be read holds up the field.
    await change('Hours');
    await part.getByRole('textbox').fill('a few');
    await save.click();
    await part.getByRole('alert').waitFor();
    assert.equal(await part.getByRole('textbox').evaluate((one) => one === (one as any).ownerDocument.activeElement), true, 'The focus is where something is wrong');
    assert.equal(await begins(hours), undefined);
    await part.getByRole('textbox').fill('7.5');
    await done();
    assert.deepEqual(await begins(hours), { is: 'value', value: 7.5 });

    await change('Start');
    await part.getByRole('combobox').selectOption({ label: 'The day the record is made' });
    await done();
    await owner.send('PATCH', `${stage.projectsApi}/fields/${lead}`, { field: { default: { is: 'maker' } } });

    // The line for a new record is below the last one.
    await cell(page, 0, 0).click();
    await page.keyboard.press('ControlOrMeta+End');
    await page.getByRole('button', { name: 'New record' }).first().click();
    const made = await until(newest, (fields) => fields[status]?.name === 'Planned', 'The new record begins with an option');
    assert.deepEqual([made[hours], made[lead]?.name], [7.5, 'Ada Lund']);
    assert.match(String(made[start]), /^\d{4}-\d\d-\d\d$/);

    // On a board the stack wins, also the one without a value.
    const { id: board } = await owner.send<{ id: string }>('POST', `${stage.projectsApi}/views`, { name: 'Board', personal: false, config: { type: 'kanban', stackFieldId: status, coverFieldId: null, filter: null, sort: [], fields: [], color: null } });
    await page.goto(`${stage.site.url}${stage.projects}/${board}`);
    const before = made[stage.fieldId('Number')] as number;
    await page.getByRole('button', { name: /^New record in (?!Planned)/ }).first().click();
    const second = await until(newest, (fields) => fields[stage.fieldId('Number')] > before, 'A record is made in the stack');
    assert.notEqual(second[status]?.name, 'Planned');
    assert.equal(second[hours], 7.5);

    // An option that goes takes the default value along, after it was said.
    await page.goto(`${stage.site.url}${stage.projects}`);
    await cell(page, 0, 0).waitFor();
    await change('Status');
    await dialog.getByRole('button', { name: 'Remove Planned' }).click();
    await save.click();
    await dialog.getByText('The default value does not fit any more').waitFor();
    assert.notEqual(await begins(status), undefined);
    await dialog.getByRole('button', { name: 'Save anyway' }).click();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(await begins(status), undefined);

    // Another type: the server says whether it fits, and here somebody can choose another one.
    await change('Hours');
    await dialog.getByRole('button', { name: /^Type:/ }).click();
    await page.getByLabel('Search for a type').fill('Long text');
    await page.keyboard.press('Enter');
    await part.getByText('taken over if it fits').waitFor();
    await part.getByRole('button', { name: 'Choose another' }).click();
    await part.getByRole('textbox').fill('Some');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
  },
};
