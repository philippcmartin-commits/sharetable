import assert from 'node:assert/strict';
import { PEOPLE } from '../demoData.ts';
import { cell, panel, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { addShowroom, beginSync, columnOf, next, passwordIfAsked, syncsIn, tableIn, valuesOf } from '../syncData.ts';

export const syncBothWays: Flow = {
  name: 'two people change both sides of a sync, the source wins a conflict, and somebody else takes it over', records: 60,
  async run(stage) {
    const { ada: api, baseId, benId } = stage.site;
    await api.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, role: 'owner' });
    const showroom = await addShowroom(stage, 'owner');
    const [ada, ben] = [await stage.signIn('ada', stage.projects), await stage.signIn('ben', `/${showroom}`)];

    const dialog = await beginSync(ben);
    await dialog.getByLabel('Name of the table here').fill('Shown projects');
    await next(dialog, 'Step 2 of 5: Fields');
    for (const name of [/^Status/, /^Budget/]) await dialog.getByRole('checkbox', { name }).check();
    await next(dialog, 'Step 3 of 5: Records');
    await next(dialog, 'Step 4 of 5: Which way');
    await dialog.getByRole('radio', { name: 'Both ways' }).check();
    await dialog.getByRole('checkbox', { name: 'Budget' }).uncheck();
    for (const name of ['New records too', 'Deleting too']) await dialog.getByRole('checkbox', { name }).check();
    await next(dialog, 'Step 5 of 5: Look at it once more');
    await dialog.getByText('These go back: Title, Status').waitFor();
    await dialog.getByRole('button', { name: 'Make the sync' }).click();
    const made = ben.getByRole('dialog', { name: 'The sync is made' });
    await passwordIfAsked(ben, PEOPLE[1].password, made);
    await made.getByRole('button', { name: 'Open the table' }).click();
    const copy = await tableIn(stage, showroom, 'Shown projects');
    await until(() => valuesOf(stage, showroom, copy, 'Title'), (now) => now.length === 60, 'All records came along');
    const source = await tableIn(stage, baseId, 'Projects');
    await ben.getByRole('columnheader', { name: 'Title Comes from another base. What you change here changes there too.' }).waitFor();
    await ben.getByRole('columnheader', { name: 'Budget Comes from another base. It can only be changed there.' }).waitFor();

    // Each changes their own side and sees the other.
    const write = async (page: typeof ben, text: string): Promise<void> => { await cell(page, 0, 0).click(); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
    await write(ben, 'Written in the copy');
    await ada.getByRole('gridcell', { name: 'Written in the copy' }).waitFor();
    await write(ada, 'Written in the source');
    await ben.getByRole('gridcell', { name: 'Written in the source' }).waitFor();
    // Made, deleted and brought back in the copy.
    await cell(ben, 0, 0).click();
    await ben.keyboard.press('Shift+Enter');
    // Before the new row has its editor, what is typed belongs to the cell that was chosen before.
    await cell(ben, 60, 0).locator('[data-editor]').waitFor();
    await until(() => valuesOf(stage, baseId, source, 'Title'), (now) => now.length === 61, 'The new record is in the source');
    await ben.keyboard.type('Made in the copy');
    await ben.keyboard.press('Enter');
    const isThere = async (): Promise<boolean> => (await valuesOf(stage, baseId, source, 'Title')).includes('Made in the copy');
    await until(isThere, (now) => now, 'The new record has its name in the source');
    assert.equal((await valuesOf(stage, baseId, source, 'Title'))[0], 'Written in the source', 'The first record is as it was');
    await ben.getByRole('gridcell', { name: 'Made in the copy' }).click({ button: 'right' });
    await ben.getByRole('menuitem', { name: 'Delete record' }).click();
    await until(isThere, (now) => !now, 'It is deleted in the source');
    await ben.getByRole('button', { name: 'Undo', exact: true }).last().click();
    await until(isThere, (now) => now, 'It is back in the source');

    // Both change the same field while it rests: the source wins, and the log says so.
    await ben.getByRole('link', { name: 'Syncs', exact: true }).click();
    const card = ben.getByRole('article', { name: 'Shown projects' });
    await card.getByRole('button', { name: 'Pause' }).click();
    await card.getByText('Somebody paused this sync.').waitFor();
    const [first] = (await api.send<{ records: { id: string }[] }>('POST', `/bases/${showroom}/tables/${copy.id}/records/query`, {})).records;
    const [from] = await stage.records();
    assert(first && from);
    const set = (base: string, table: typeof copy, id: string, text: string) => api.send('PATCH', `/bases/${base}/tables/${table.id}/records`, { records: [{ id, fields: { [columnOf(table, 'Title')]: text } }] });
    await set(showroom, copy, first.id, 'Loses');
    await set(baseId, source, from.id, 'Wins');
    await card.getByRole('button', { name: 'Let it go on' }).click();
    await until(() => valuesOf(stage, showroom, copy, 'Title'), (now) => now.includes('Wins') && !now.includes('Loses'), 'The source won');
    await card.getByRole('button', { name: 'What happened' }).click();
    await card.getByText('"Title" was changed on both sides at the same time. The source won.').waitFor();
    await card.getByRole('link', { name: 'Open: Wins' }).click();
    await panel(ben).getByRole('heading', { name: 'Wins' }).waitFor();
    await panel(ben).getByRole('tab', { name: 'History' }).click();
    await panel(ben).getByText('Loses').first().waitFor();

    // Ben can't see a field any more, so it stops working with his rights. Ada hears of it and takes it over.
    await api.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, role: 'editor' });
    await api.send('PUT', `/bases/${baseId}/field-rules`, { principal: { type: 'user', id: benId }, fieldId: stage.fieldId('Budget'), access: 'hidden' });
    await set(baseId, source, from.id, 'After the rule');
    const after = await stage.signIn('ben', `/${showroom}/${copy.id}`);
    await after.getByText('This sync works with your rights, and you no longer have all that it needs.').waitFor();
    await ada.getByRole('button', { name: /Notifications, 1 unread/ }).click();
    await ada.getByRole('button', { name: /is paused\. A right that it needs is missing/ }).click();
    const own = ada.getByRole('article');
    await own.getByText('The person whose rights this sync uses no longer has all that it needs.').waitFor();
    assert.equal((await valuesOf(stage, showroom, copy, 'Title')).includes('After the rule'), false);
    await own.getByRole('button', { name: 'Take over' }).click();
    const question = ada.getByRole('dialog', { name: 'Take this sync over?' });
    await question.getByText('It is paused, and goes on with it.').waitFor();
    await question.getByRole('button', { name: 'Take over' }).click();
    await passwordIfAsked(ada, PEOPLE[0].password, own.getByText('You', { exact: true }));
    await until(() => valuesOf(stage, showroom, copy, 'Title'), (now) => now.includes('After the rule'), 'It goes on with the rights of Ada');
    await after.getByText('nothing arrives from there at the moment').waitFor({ state: 'detached' });

    // At the end the copy is a table like any other.
    await own.getByRole('button', { name: 'End', exact: true }).click();
    await ada.getByRole('dialog', { name: 'End this sync?' }).getByRole('button', { name: 'End the sync' }).click();
    await until(() => syncsIn(stage, showroom), (now) => now.length === 0, 'The sync is ended');
    await after.getByRole('columnheader', { name: /^Budget(?!.*Comes from)/ }).waitFor();
    assert.equal((await tableIn(stage, showroom, 'Shown projects')).sync, undefined);
    assert.equal((await valuesOf(stage, showroom, copy, 'Title')).length, 61);
  },
};
