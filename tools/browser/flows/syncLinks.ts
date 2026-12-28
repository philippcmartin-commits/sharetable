import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { cell, fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { addShowroom, beginSync, columnOf, next, passwordIfAsked, syncsIn, tableIn, valuesOf } from '../syncData.ts';

export const syncLinks: Flow = {
  name: 'a linked table comes along with a sync, links are changed and made in the copy, and names are linked to a table of one\'s own', records: 40,
  async run(stage) {
    await along(stage);
    await names(stage);
  },
};
interface Linked { id: string; name: string }
const linkedIn = (value: unknown): string[] => ((value ?? []) as Linked[]).map(({ name }) => name);
/** What the first project links to. */
const firstLink = async (stage: Stage, baseId: string, table: string, field: string): Promise<string[]> => linkedIn((await valuesOf(stage, baseId, await tableIn(stage, baseId, table), field))[0]);

async function along(stage: Stage): Promise<void> {
  const { baseId } = stage.site;
  const showroom = await addShowroom(stage, 'editor');
  const ada = await stage.signIn('ada', `/${showroom}`);
  const dialog = await beginSync(ada);
  await next(dialog, 'Step 2 of 5: Fields');
  await dialog.getByRole('checkbox', { name: /^Client The names/ }).check();
  await next(dialog, 'Step 3 of 6: Linked tables');
  await dialog.getByRole('radio', { name: 'Bring "Clients" along too, so it stays a real link' }).check();
  const clients = dialog.getByRole('region', { name: 'Clients' });
  assert.equal(await clients.getByRole('checkbox', { name: /^Name/ }).isChecked(), true, 'What names the clients is chosen');
  assert.equal(await clients.getByRole('checkbox', { name: /^City/ }).isChecked(), false, 'Nothing else of them comes along by itself');
  await clients.getByRole('radio', { name: 'Both ways' }).check();
  await clients.getByRole('checkbox', { name: 'New records too' }).check();
  await next(dialog, 'Step 4 of 6: Records');
  await next(dialog, 'Step 5 of 6: Which way');
  await dialog.getByRole('radio', { name: 'Both ways' }).check();
  await next(dialog, 'Step 6 of 6: Look at it once more');
  await dialog.getByRole('heading', { name: 'What they see of "Clients"' }).waitFor();
  await dialog.getByRole('button', { name: 'Make the sync' }).click();
  const made = ada.getByRole('dialog', { name: /made$/ });
  await passwordIfAsked(ada, PEOPLE[0].password, made);
  await made.getByRole('button', { name: 'Open the table' }).click();
  assert.equal((await syncsIn(stage, showroom)).length, 2);

  // Ben has no way into the source's rules, but may edit the copy.
  const source = await tableIn(stage, baseId, 'Projects');
  const copy = await tableIn(stage, showroom, 'Projects');
  await until(() => firstLink(stage, showroom, 'Projects', 'Client'), (now) => now.length === 1, 'The link is there');
  const ben = await stage.signIn('ben', `/${showroom}/${copy.id}`);
  const watching = await stage.signIn('ada', `/${baseId}/${source.id}`);
  const column = copy.fields.findIndex(({ name }) => name === 'Client');
  await ben.getByRole('columnheader', { name: 'Client Comes from another base. What you change here changes there too.' }).waitFor();
  const old = (await firstLink(stage, baseId, 'Projects', 'Client'))[0];
  const other = (await valuesOf(stage, baseId, await tableIn(stage, baseId, 'Clients'), 'Name') as string[]).find((name) => name !== old)!;
  await choose(ben, column, other, other);
  await until(() => firstLink(stage, baseId, 'Projects', 'Client'), (now) => now.join() === other, 'The source has the other client');
  await choose(ben, column, 'Harbour Lights', 'Create Harbour Lights');
  await until(() => firstLink(stage, baseId, 'Projects', 'Client'), (now) => now.join() === 'Harbour Lights', 'The source has the new client');
  await watching.getByRole('gridcell', { name: 'Harbour Lights' }).waitFor();
  assert((await valuesOf(stage, baseId, await tableIn(stage, baseId, 'Clients'), 'Name')).includes('Harbour Lights'), 'It is a client like the others');
}
async function choose(page: Page, column: number, typed: string, offered: string): Promise<void> {
  await cell(page, 0, column).click();
  await page.keyboard.press('Enter');
  await page.keyboard.type(typed);
  await page.getByRole('option', { name: offered, exact: true }).click();
  await cell(page, 0, column).getByText(typed).waitFor();
}

/** The same projects with only the names of the clients, in a base with a table of its own. */
async function names(stage: Stage): Promise<void> {
  const { ada: api, baseId, tables } = stage.site;
  const base = await addShowroom(stage, 'editor');
  await api.send('POST', `/bases/${base}/syncs`, { sourceTableId: tables.projects.id, name: 'Shown projects', fields: ['Title', 'Client'].map((name) => ({ fieldId: stage.fieldId(name), goesBack: false })) });
  const copy = await tableIn(stage, base, 'Shown projects');
  const ada = await stage.signIn('ada', `/${base}/${copy.id}`);
  const menuOf = async (field: string, item: string): Promise<void> => {
    await ada.getByRole('columnheader', { name: new RegExp(`^${field}`) }).click({ button: 'right' });
    await ada.getByRole('menuitem', { name: item }).click();
  };
  await menuOf('Client', 'Link these names to a table here');
  const dialog = ada.getByRole('dialog', { name: 'Link the names in "Client" to a table here' });
  await dialog.getByText('Nothing of it goes back to the other base.').waitFor();
  await dialog.getByRole('radio', { name: 'To a new table' }).check();
  await dialog.getByLabel('Name of the new table').fill('Our contacts');
  await dialog.getByLabel('Name of the new field').fill('Contact');
  await dialog.getByRole('button', { name: 'Link the names' }).click();
  await dialog.waitFor({ state: 'detached' });
  await ada.getByRole('columnheader', { name: /^Contact Follows names from another base/ }).waitFor();
  const linked = () => firstLink(stage, base, 'Shown projects', 'Contact');
  await until(linked, (now) => now.join() === 'Harbour Lights', 'The name is a record here');

  // Another name in the source, and the record here has it too.
  const clients = await tableIn(stage, baseId, 'Clients');
  const { records } = await api.send<{ records: { id: string; fields: Record<string, unknown> }[] }>('POST', `/bases/${baseId}/tables/${clients.id}/records/query`, {});
  const harbour = records.find(({ fields }) => fields[columnOf(clients, 'Name')] === 'Harbour Lights')!;
  await api.send('PATCH', `/bases/${baseId}/tables/${clients.id}/records`, { records: [{ id: harbour.id, fields: { [columnOf(clients, 'Name')]: 'Harbour Lamps' } }] });
  await until(linked, (now) => now.join() === 'Harbour Lamps', 'The record that the sync made has the new name');
  await ada.getByRole('gridcell', { name: 'Harbour Lamps' }).nth(1).waitFor();
  const before = records.length;

  // The names themselves become a link. The other one stays as it is, and the page of the syncs says so.
  await menuOf('Client', 'Make it a real link');
  const real = ada.getByRole('dialog', { name: 'Make "Client" a real link' });
  await real.getByRole('checkbox', { name: /^City/ }).waitFor();
  await real.getByRole('button', { name: 'Next' }).click();
  await real.getByRole('heading', { name: 'What changes here' }).waitFor();
  await real.getByText('A link here follows these names. It stays with all it has, but follows no longer.').waitFor();
  await real.getByRole('button', { name: 'Make it a link' }).click();
  await passwordIfAsked(ada, PEOPLE[0].password, ada.getByText(/^"Client" is a link now/));
  await until(() => firstLink(stage, base, 'Shown projects', 'Client'), (now) => now.join() === 'Harbour Lamps', 'The names are a link');
  assert.equal((await linked()).join(), 'Harbour Lamps');
  assert.equal((await valuesOf(stage, baseId, clients, 'Name')).length, before, 'Nothing was made in the source');
  await ada.goto(`${stage.site.url}/${base}/syncs/${copy.id}`);
  const card = ada.getByRole('article', { name: 'Shown projects' });
  await card.getByRole('button', { name: 'What happened' }).click();
  await card.getByText('"Contact" follows the names of the source no longer. Its links stay.').waitFor();
  await ada.setViewportSize({ width: 375, height: 740 });
  await fits(ada);
}
