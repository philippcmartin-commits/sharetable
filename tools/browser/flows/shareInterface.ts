import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { CreatedTable } from '../../../packages/shared/src/index.ts';
import { PEOPLE } from '../demoData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const CLIENT = { email: 'cleo@example.com', name: 'Cleo Varga', password: 'nine paper kites over hills' } as const;
const field = (name: string) => ({ name, type: 'text', options: {} });

/** Two clients with a job and an invoice each, and one page for both of them. */
async function portal({ site: { ada, baseId } }: Stage): Promise<{ at: string; addInvoices: () => Promise<string> }> {
  const inBase = `/bases/${baseId}`;
  const table = (name: string, fields: object[]) => ada.send<CreatedTable>('POST', `${inBase}/tables`, { name, fields });
  const bills = await table('Invoices', [field('Number'), field('For')]);
  const jobs = await table('Jobs', [field('Job'), field('Customer'), { name: 'Invoice', type: 'link', options: { tableId: bills.id } }]);
  for (const name of ['Acme', 'Bolt']) {
    const { records: [bill] } = await ada.send<{ records: { id: string }[] }>('POST', `${inBase}/tables/${bills.id}/records`, { records: [{ fields: { [bills.fieldIds[0]!]: `Bill for ${name}`, [bills.fieldIds[1]!]: name } }] });
    await ada.send('POST', `${inBase}/tables/${jobs.id}/records`, { records: [{ fields: { [jobs.fieldIds[0]!]: `Roof of ${name}`, [jobs.fieldIds[1]!]: name, [jobs.fieldIds[2]!]: [bill!.id] } }] });
  }
  const { id } = await ada.send<{ id: string }>('POST', `${inBase}/interfaces`, { name: 'Client portal', description: '', picture: { icon: 'clipboard', color: 'purple' } });
  const pages = `${inBase}/interfaces/${id}/pages`;
  const add = (name: string, { id: tableId, fieldIds }: CreatedTable, fields: number) => ada.send<{ id: string; revision: string }>('POST', pages, { name, draft: {
    type: 'list', description: '', userFilters: [], buttons: [], layout: { as: 'grid', group: [], rowHeight: 'short' },
    source: { tableId, filter: null, sort: [], fields: fieldIds.slice(0, fields).map((fieldId) => ({ fieldId, editable: false })), allowCreate: false, allowDelete: false, allowComments: true, detailPageId: null },
  } });
  const made = await add('Your jobs', jobs, 3);
  await ada.send('POST', `${pages}/${made.id}/publish`, { ifRevision: made.revision });
  return { at: `/i/${baseId}/${id}`, addInvoices: async () => (await add('Your invoices', bills, 2)).id };
}
/** A second page, with a table that the client was allowed to see by name. Now its records would show, so the window asks, and limits it right there. */
async function publishInvoices(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const window = page.getByRole('dialog', { name: 'Publish "Your invoices"' });
  const acme = window.getByRole('region', { name: 'Acme, 1 person' });
  await acme.getByText('They see every record that the pages show, also those of other clients.').waitFor();
  await acme.getByRole('combobox', { name: 'What they see of Invoices' }).selectOption({ label: 'Choose what they see' });
  await window.getByRole('button', { name: 'Publish', exact: true }).click();
  await window.getByText('Say for each table what people from outside see.').waitFor();
  await acme.getByRole('combobox', { name: 'What they see of Invoices' }).selectOption({ label: 'Only records where …' });
  await acme.getByRole('button', { name: 'Condition', exact: true }).click();
  await acme.getByRole('combobox', { name: 'Field' }).selectOption({ label: 'For' });
  await acme.getByRole('combobox', { name: 'Condition', exact: true }).selectOption({ label: 'is' });
  await acme.getByRole('textbox', { name: 'Value' }).fill('Acme');
  await page.setViewportSize({ width: 360, height: 740 });
  await fits(page);
  await page.setViewportSize({ width: 1380, height: 860 });
  await window.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByText('"Your invoices" is published.').waitFor();
}
/** Everything that stands on the screen, also for screen readers. */
const said = (page: Page): Promise<string> => page.evaluate('document.title + document.body.innerText + [...document.querySelectorAll("[aria-label]")].map((one) => one.getAttribute("aria-label")).join(" ")');

export const shareInterface: Flow = {
  name: 'an interface for a client: shared, limited, looked at before, opened on a phone, and with a second table later', records: 5,
  async run(stage) {
    const { at, addInvoices } = await portal(stage);
    const page = await stage.signIn('ada', at);
    await page.getByRole('main').getByRole('button', { name: 'Share' }).click();
    const share = page.getByRole('dialog', { name: 'Share Client portal' });
    await share.getByRole('textbox', { name: 'Email' }).fill(CLIENT.email);
    await share.getByRole('checkbox', { name: 'They see only what is theirs' }).check();
    await share.getByLabel('Name of the group').fill('Acme');

    // Nothing is taken for limited that isn't: every table needs a word, and the server has the last one.
    const jobs = share.getByRole('combobox', { name: 'What they see of Jobs' });
    await jobs.selectOption({ label: 'Only records where …' });
    await share.getByRole('button', { name: 'Invite them' }).click();
    await until(() => share.innerText(), (now) => /condition|each table/.test(now), 'It says what is missing');
    await share.getByRole('button', { name: 'Condition', exact: true }).click();
    await share.getByRole('combobox', { name: 'Field' }).selectOption({ label: 'Customer' });
    await share.getByRole('combobox', { name: 'Condition', exact: true }).selectOption({ label: 'is' });
    await share.getByRole('textbox', { name: 'Value' }).fill('Acme');
    await share.getByRole('button', { name: 'Invite them' }).click();
    await share.getByText('Say for each table what this client sees.').waitFor();
    await share.getByRole('combobox', { name: 'What they see of Invoices' }).selectOption({ label: 'All records' });
    await share.getByText('They see the names of all its records').waitFor();

    // As the client will see it, before there is one.
    await share.getByRole('button', { name: 'Look at it as they will' }).click();
    const bar = page.getByRole('region', { name: 'Seen as someone else' });
    await bar.waitFor();
    await page.getByText('Roof of Acme').first().waitFor();
    assert.doesNotMatch(await said(page), /Bolt|Productions|Studio North/);
    assert.equal(await page.getByRole('main').getByRole('button', { name: 'Share' }).count(), 0);
    assert.deepEqual((await stage.site.ada.send<{ groups: unknown[] }>('GET', '/groups')).groups, [], 'Looking makes nothing');
    await bar.getByRole('button', { name: 'Stop' }).click();

    // Back at the window, with everything as it was entered.
    await share.waitFor();
    assert.equal(await share.getByRole('textbox', { name: 'Email' }).inputValue(), CLIENT.email);
    assert.equal(await share.getByRole('textbox', { name: 'Value' }).inputValue(), 'Acme');
    await page.setViewportSize({ width: 360, height: 740 });
    await fits(page);
    assert.equal(await share.evaluate((window) => (window as unknown as { scrollWidth: number; clientWidth: number }).scrollWidth - (window as unknown as { clientWidth: number }).clientWidth), 0, 'The window fits a phone');
    await page.setViewportSize({ width: 1380, height: 860 });
    await share.getByRole('button', { name: 'Invite them' }).click();
    const made = page.getByRole('dialog', { name: `Invite for ${CLIENT.email}` });
    const link = await made.getByRole('textbox').inputValue();
    await made.getByRole('button', { name: 'Close' }).last().click();
    await share.getByRole('region', { name: 'Open invites' }).getByText(CLIENT.email).waitFor();
    await share.getByText('Who is in it, and what they see').click();
    await share.getByText('only the records that match its rule').waitFor();

    // On the phone of the client.
    const phone = await stage.page({ width: 360, height: 740 });
    await phone.goto(link);
    await phone.getByRole('heading', { name: 'You are invited to “Client portal”' }).waitFor();
    await phone.getByLabel('Your name').fill(CLIENT.name);
    await phone.getByLabel('Password').fill(CLIENT.password);
    await phone.getByRole('button', { name: 'Create account' }).click();
    await phone.getByText('Roof of Acme').first().waitFor();
    assert(new URL(phone.url()).pathname.startsWith(`${at}/pag`), 'Right in the interface, not in a list');
    await phone.getByText('Client portal', { exact: true }).first().waitFor();
    await fits(phone);
    assert.doesNotMatch(await said(phone), /Roof of Bolt|Productions|Studio North/);
    await phone.getByRole('button', { name: 'Show sidebar' }).click();
    await phone.getByRole('navigation', { name: 'Pages' }).getByText('Client portal').waitFor();
    assert.doesNotMatch(await said(phone), /Productions|Studio North|All workspaces/);
    // The way to the start leads back here, and so does "back".
    await phone.getByRole('link', { name: 'Shared with you' }).click();
    await until(async () => new URL(phone.url()).pathname, (path) => path.startsWith(`${at}/pag`), 'The start is the interface');
    await phone.goBack();
    await phone.getByText('Roof of Acme').first().waitFor();

    // Ben edits this base, but gives nobody anything in it.
    const ben = await stage.signIn('ben', at);
    await ben.getByText('Roof of Bolt').first().waitFor();
    assert.equal(await ben.getByRole('button', { name: 'Share' }).count(), 0, `${PEOPLE[1].name} may not share`);

    await publishInvoices(page, `${stage.site.url}${at}/${await addInvoices()}?build=1`);
    await phone.reload();
    await phone.getByRole('button', { name: 'Show sidebar' }).click();
    await phone.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Your invoices' }).click();
    await phone.getByText('Bill for Acme').first().waitFor();
    assert.doesNotMatch(await said(phone), /Bill for Bolt/);

    // Without the rule everything would be open. The question comes first, and "no" changes nothing.
    await page.goto(`${stage.site.url}/${stage.site.baseId}/access`);
    await page.getByRole('navigation', { name: 'Access sections' }).getByRole('button', { name: 'Record rules' }).click();
    await page.getByRole('button', { name: 'Remove the rule for Acme (group) on Invoices' }).click();
    await page.getByRole('dialog', { name: 'Remove the rule for Acme (group) on Invoices?' }).getByRole('button', { name: 'Remove' }).click();
    const question = page.getByRole('dialog', { name: 'Open it to people from outside?' });
    await question.getByText('they would see all records of “Invoices”').waitFor();
    await question.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('dialog', { name: 'Remove the rule for Acme (group) on Invoices?' }).getByRole('button', { name: 'Cancel' }).click();
    await phone.reload();
    await phone.getByText('Bill for Acme').first().waitFor();
    assert.doesNotMatch(await said(phone), /Bill for Bolt/);
    await page.goto(`${stage.site.url}${at}`);

    // Taken out of the group, and nothing is left instead of everything.
    await page.reload();
    await page.getByRole('main').getByRole('button', { name: 'Share' }).click();
    await share.getByText('Who is in it, and what they see').click();
    await share.getByRole('button', { name: `Take ${CLIENT.name} out of Acme` }).click();
    await page.getByRole('dialog', { name: `Take ${CLIENT.name} out of Acme?` }).getByRole('button', { name: 'Take out' }).click();
    await phone.getByRole('heading', { name: 'Sign in to ShareTable' }).waitFor();
    await phone.getByLabel('Email').fill(CLIENT.email);
    await phone.getByLabel('Password').fill(CLIENT.password);
    await phone.getByRole('button', { name: 'Sign in' }).click();
    await phone.getByText('Nobody has shared anything with you so far.', { exact: false }).or(phone.getByRole('heading', { name: 'Not found' })).first().waitFor();
  },
};
