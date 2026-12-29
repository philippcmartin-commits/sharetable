import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { cell, panel, shows, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const interfaceReader: Flow = {
  name: 'somebody with an interface only finds it, works in its list, comments and looks behind a chart, and nothing of the base opens', records: 60,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId } = site;
    const { interfaceId, pages } = await addDemoInterface(ada, new Client(site.url), site);
    const page = await stage.signIn('cem');
    await page.getByRole('heading', { name: 'Good to have you here' }).waitFor();
    assert.equal(new URL(page.url()).pathname, `/i/${baseId}/${interfaceId}/${pages.welcome}`, 'The address says which page it is');
    // The one notification says who gave the access.
    await until(() => page.title(), (now) => now === '(1) Welcome · Production desk · Toastable', 'The name of the tab');
    for (const name of ['Automations', 'Access', 'API', 'Trash', 'Clients']) assert.equal(await page.getByRole('link', { name, exact: true }).count(), 0, `"${name}" is not mentioned`);

    // The list, narrowed down. The address knows it, so "back" and a new start of the page do as well.
    await page.getByRole('main').getByRole('link', { name: 'Projects', exact: true }).click();
    await cell(page, 0, 0).waitFor();
    const records = () => page.getByTitle('Records').innerText();
    const all = await until(records, (now) => Number(now) > 0, 'The number of projects');
    await page.getByRole('button', { name: 'Status', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Options/ }).click();
    await page.getByRole('option', { name: 'Planned' }).click();
    const planned = await until(records, (now) => Number(now) < Number(all), 'Fewer projects are planned');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Status: Planned' }).waitFor();
    await page.reload();
    await until(records, (now) => now === planned, 'The filter is still there');
    await page.goBack();
    await until(records, (now) => now === all, '"Back" takes the filter away');
    await page.goForward();
    await until(records, (now) => now === planned, '"Forward" brings it back');
    await page.getByRole('button', { name: 'Clear' }).click();
    await until(records, (now) => now === all, 'All of them again');

    // A record on its own page, with a field that the list doesn't have.
    await cell(page, 0, 0).click();
    await page.keyboard.press('Space');
    const recordId = await until(async () => /rec\w+/.exec(page.url())?.[0] ?? '', (id) => id !== '', 'The record is in the address');
    const read = async () => (await ada.send<{ fields: Record<string, unknown> }>('GET', `${stage.projectsApi}/records/${recordId}`)).fields;
    const title = panel(page).getByRole('region', { name: 'Title' }).getByRole('textbox');
    await title.fill('Aardvark film');
    await title.press('Tab');
    await until(read, (fields) => fields[stage.fieldId('Title')] === 'Aardvark film', 'The title was not saved');
    await shows(cell(page, 0, 0), 'Aardvark film');
    await panel(page).getByRole('region', { name: 'Notes' }).waitFor();
    // Another client, out of those that the page offers, and a file.
    await panel(page).getByRole('region', { name: 'Client' }).getByRole('button').first().click();
    const offered = page.getByRole('option');
    await until(async () => (await offered.allInnerTexts()).filter((name) => name.includes('&')).length, (now) => now > 1, 'Clients are offered');
    const other = page.getByRole('option', { selected: false }).filter({ hasText: '&' }).first();
    const name = (await other.innerText()).trim();
    await other.click();
    // The client before goes by itself, because there can be only one.
    await until(read, (fields) => JSON.stringify(fields[stage.fieldId('Client')]).includes(name), 'The client was not saved');
    await panel(page).locator('input[type=file]').setInputFiles({ name: 'plan.txt', mimeType: 'text/plain', buffer: Buffer.from('plan') });
    await until(read, (fields) => JSON.stringify(fields[stage.fieldId('Files')] ?? null).includes('plan.txt'), 'The file was not saved');
    await panel(page).getByRole('tab', { name: 'Comments' }).click();
    await panel(page).getByLabel('Write a comment').fill('When do we begin?');
    await page.keyboard.press('ControlOrMeta+Enter');
    await panel(page).getByRole('listitem').filter({ hasText: 'When do we begin?' }).first().waitFor();
    const { comments } = await ada.send<{ comments: { id: string; text: string; author: { name: string } }[] }>('GET', `${stage.projectsApi}/records/${recordId}/comments`);
    assert.deepEqual(comments.map(({ text, author }) => [text, author.name]), [['When do we begin?', 'Cem Arslan']]);
    // Who works in the base has no name beside a comment and in the history, only the reader has.
    const thread = `${stage.projectsApi}/records/${recordId}/comments/${comments[0]?.id}`;
    await ada.send('PUT', `${thread}/reactions`, { emoji: '👍', on: true });
    await panel(page).getByRole('button', { name: '👍 1: Someone' }).waitFor();
    await ada.send('PUT', `${thread}/resolved`, { resolved: true });
    await panel(page).getByText('Resolved', { exact: true }).waitFor();
    await ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: recordId, fields: { [stage.fieldId('Title')]: 'Aardvark film 2' } }] });
    await panel(page).getByRole('tab', { name: 'History' }).click();
    await panel(page).getByText('Someone changed Title').waitFor();
    await panel(page).getByText('Cem Arslan changed Title').waitFor();
    await panel(page).getByRole('button', { name: /^Close/ }).click();

    // Undo works in the list. Deleting asks first, because nobody can bring something back through a page.
    await cell(page, 1, 0).click();
    const before = await cell(page, 1, 0).innerText();
    await page.keyboard.type('Abacus');
    await page.keyboard.press('Enter');
    await shows(cell(page, 1, 0), 'Abacus');
    await page.getByRole('button', { name: /^Undo: / }).click();
    await shows(cell(page, 1, 0), before);

    // The dashboard follows what others do, and a bar leads to its records.
    await page.getByRole('link', { name: 'Numbers' }).click();
    const number = page.getByRole('region', { name: 'Projects', exact: true });
    await until(() => number.innerText(), (now) => now.includes('60'), 'The number of projects');
    await ada.send('POST', `${stage.projectsApi}/records`, { records: [{ fields: { [stage.fieldId('Title')]: 'One more' } }] });
    await until(() => number.innerText(), (now) => now.includes('61'), 'The number follows');
    const chart = page.getByRole('region', { name: 'Projects by status' }).getByRole('slider');
    await chart.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Projects by status' }).waitFor();
    await page.getByText(/^Status: /).waitFor();
    await cell(page, 0, 0).waitFor();
    assert.match(page.url(), /\?item=3&filter=/, 'Also the records behind a bar have an address');
    await page.goBack();
    await number.waitFor();

    // By hand to places of the base. The same answer as for a base that never was.
    const [table, never] = [`${baseId}/${site.tables.projects.id}`, 'appAAAAAAAAAAAAAA'];
    const said: string[] = [];
    for (const path of [never, baseId, table, `${table}/${recordId}`, `${baseId}/automations`, `${baseId}/access`, `${baseId}/trash`, `${baseId}/api`]) {
      await page.goto(`${site.url}/${path}`);
      said.push(await until(() => page.getByRole('main').innerText(), (now) => !now.includes('…') && now.trim() !== '', `Something is said about ${path}`));
    }
    assert.deepEqual([...new Set(said.slice(0, 4))].length, 1, `A closed base looks like one that doesn't exist: ${said.join(' / ')}`);
    for (const text of said) assert.doesNotMatch(text, /Aardvark|Clients|Budget/);
    await page.goto(`${site.url}/i/${baseId}/${interfaceId}/pagAAAAAAAAAAAAAA`);
    await page.getByRole('heading', { name: 'Not found' }).waitFor();
  },
};
