import assert from 'node:assert/strict';
import { PEOPLE } from '../demoData.ts';
import { cell, fits, panel, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { addShowroom, beginSync, columnOf, next, passwordIfAsked, syncsIn, tableIn, valuesOf } from '../syncData.ts';

export const syncOneWay: Flow = {
  name: 'a table is kept up to date in another base, where nobody can change it, and pauses instead of guessing', records: 60,
  async run(stage) {
    const { ada: api, baseId, url } = stage.site;
    const showroom = await addShowroom(stage, 'editor');
    const ada = await stage.signIn('ada', `/${showroom}`);

    // Made in the dialog, step by step.
    const dialog = await beginSync(ada);
    await next(dialog, 'Step 2 of 5: Fields');
    const title = dialog.getByRole('checkbox', { name: /^Title/ });
    assert.equal(await title.isChecked(), true, 'What names the records is chosen');
    assert.equal(await dialog.getByRole('checkbox', { name: /^Budget/ }).isChecked(), false, 'Nothing else comes along by itself');
    await title.uncheck();
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('alert').getByText('Choose at least one field.').waitFor();
    for (const name of [/^Title/, /^Status/, /^Hours/, /^Client The names/]) await dialog.getByRole('checkbox', { name }).check();
    await next(dialog, 'Step 3 of 6: Linked tables');
    assert.equal(await dialog.getByRole('radio', { name: 'Only the names, as text' }).isChecked(), true, 'No table comes along by itself');
    await next(dialog, 'Step 4 of 6: Records');
    await dialog.getByRole('radio', { name: 'Only records that match conditions' }).check();
    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('alert').getByText('Add a condition, or choose all records.').waitFor();
    await dialog.getByRole('button', { name: 'Condition', exact: true }).click();
    await dialog.getByLabel('Field', { exact: true }).selectOption({ label: 'Hours' });
    await dialog.getByRole('group', { name: 'Filter' }).getByRole('combobox').nth(1).selectOption({ label: 'is not empty' });
    await next(dialog, 'Step 5 of 6: Which way');
    assert.equal(await dialog.getByRole('radio', { name: 'One way' }).isChecked(), true);
    await dialog.getByRole('button', { name: 'Back' }).click();
    assert.equal(await dialog.getByLabel('Field', { exact: true }).inputValue(), stage.fieldId('Hours'), 'Going back loses nothing');
    await next(dialog, 'Step 5 of 6: Which way');
    await next(dialog, 'Step 6 of 6: Look at it once more');
    await dialog.getByText('At the moment: Ada Lund, Ben Okoye').waitFor();
    await dialog.getByRole('button', { name: 'Make the sync' }).click();
    const made = ada.getByRole('dialog', { name: 'The sync is made' });
    await passwordIfAsked(ada, PEOPLE[0].password, made);
    await made.getByText('All records are here.').waitFor();
    assert.equal(await made.getByText('the rest arrives by itself').count(), 0, 'Nothing is missing any more');
    await made.getByRole('button', { name: 'Open the table' }).click();

    // In the copy: signs, words, and no way in.
    const copy = await tableIn(stage, showroom, 'Projects');
    const ben = await stage.signIn('ben', `/${showroom}/${copy.id}`);
    await ben.getByRole('columnheader', { name: 'Hours Comes from another base. It can only be changed there.' }).waitFor();
    await ben.getByRole('link', { name: 'Projects Comes from another base' }).waitFor();
    await cell(ben, 0, 0).dblclick();
    await ben.getByText('Title: Comes from another base. It can only be changed there.').waitFor();
    await cell(ben, 0, 1).click({ button: 'right' });
    for (const name of ['Edit cell', 'New record', 'Delete record']) assert.equal(await ben.getByRole('menuitem', { name }).getAttribute('aria-disabled'), 'true', `${name} is closed`);
    await ben.keyboard.press('Escape');
    await ben.getByRole('button', { name: 'Synced' }).click();
    await ben.getByText('This table comes from "Projects" in "Productions".').waitFor();
    assert.equal(await ben.getByRole('link', { name: 'Open the sync' }).count(), 0, 'An editor doesn\'t manage it');
    await ben.keyboard.press('Escape');

    // What changes in the source arrives while somebody looks.
    const project = (await stage.records()).find(({ fields }) => fields[stage.fieldId('Hours')] !== null);
    assert(project);
    await api.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: project.id, fields: { [stage.fieldId('Title')]: 'Fresh from the source' } }] });
    await ben.getByRole('gridcell', { name: 'Fresh from the source' }).first().click();
    await ben.keyboard.press('Space');
    await panel(ben).getByText('It can only be changed there.').first().waitFor();
    await panel(ben).getByRole('tab', { name: 'History' }).click();
    await panel(ben).getByText(/through the sync/).first().waitFor();
    await ben.keyboard.press('Escape');
    // One that stops matching leaves.
    const count = (await valuesOf(stage, showroom, copy, 'Title')).length;
    await api.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: project.id, fields: { [stage.fieldId('Hours')]: null } }] });
    await ben.getByRole('gridcell', { name: 'Fresh from the source' }).waitFor({ state: 'detached' });
    assert.equal((await valuesOf(stage, showroom, copy, 'Title')).length, count - 1);

    // Whoever can't open the source hears of no names. A role that is taken away also ends the session.
    await api.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: stage.site.benId }, scope: { level: 'base', id: baseId }, role: 'none' });
    const after = await stage.signIn('ben', `/${showroom}/${copy.id}`);
    await after.getByRole('button', { name: 'Synced' }).click();
    await after.getByText('This table comes from another base.', { exact: true }).waitFor();
    assert.equal(await after.getByText('Productions').count(), 0);
    await after.keyboard.press('Escape');

    // A condition whose field is gone pauses it, and the records stay.
    await api.send('DELETE', `${stage.projectsApi}/fields/${stage.fieldId('Hours')}`);
    await after.getByText('nothing arrives from there at the moment').waitFor();
    await after.getByText('Whoever manages access to this base can see why.').waitFor();
    assert.equal((await valuesOf(stage, showroom, copy, 'Title')).length, count - 1);
    await ada.getByText('The conditions of this sync use a field or an option that is gone or has changed.').waitFor();
    await ada.getByRole('link', { name: 'Open the sync' }).click();
    await ada.getByRole('button', { name: 'Choose new conditions' }).click();
    const change = ada.getByRole('dialog', { name: 'Change the sync' });
    await change.getByText('The conditions so far use a field that is gone.').waitFor();
    await change.getByRole('button', { name: 'Save and let it go on' }).click();
    await change.getByRole('alert').getByText('Choose which records come along.').waitFor();
    await change.getByRole('radio', { name: 'All records' }).check();
    await change.getByRole('checkbox', { name: /^Rating/ }).check();
    await change.getByRole('button', { name: 'Save and let it go on' }).click();
    await change.waitFor({ state: 'detached' });
    await until(async () => (await valuesOf(stage, showroom, copy, 'Title')).length, (now) => now === 60, 'All records are there');
    await after.getByText('nothing arrives from there at the moment').waitFor({ state: 'detached' });
    await after.getByRole('columnheader', { name: /^Rating Comes from another base/ }).waitFor();
    await after.getByRole('columnheader', { name: /^Hours(?!.*Comes from)/ }).waitFor();

    // The other side sees it too, and the page works on a phone.
    await ada.goto(`${url}/${baseId}/syncs/${stage.site.tables.projects.id}`);
    const card = ada.getByRole('article', { name: 'Projects' });
    await card.getByText('Showroom / Projects').waitFor();
    await card.getByRole('button', { name: 'What happened' }).click();
    await card.getByText('Ada Lund changed this sync.').first().waitFor();
    await card.getByText('It paused by itself. Its conditions use a field or an option that is gone.').waitFor();
    await ada.setViewportSize({ width: 375, height: 740 });
    await card.getByRole('button', { name: 'Fields and records' }).click();
    await card.getByRole('region', { name: 'Fields of this sync' }).waitFor();
    await fits(ada);
    const [sync] = await syncsIn(stage, showroom);
    assert(sync?.fields.every(({ goesBack }) => !goesBack));
    assert(columnOf(await tableIn(stage, showroom, 'Projects'), 'Rating'));
  },
};
