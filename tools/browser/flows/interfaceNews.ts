import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { cell, panel, shows, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const interfaceNews: Flow = {
  name: 'a page changes while somebody works on it, a button on it starts an automation, a notification leads to it, and it is taken back', records: 20,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, tables: { projects } } = site;
    const { interfaceId, pages, guestId, change, publish, source } = await addDemoInterface(ada, new Client(site.url), site);
    const inInterface = `/bases/${baseId}/interfaces/${interfaceId}/pages`;
    const title = stage.fieldId('Title');
    const page = await stage.signIn('cem', `/i/${baseId}/${interfaceId}/${pages.projects}`);
    await cell(page, 0, 0).waitFor();

    // Nobody is in the middle of something: it changes by itself.
    await change(pages.projects, { description: 'Now with another sentence.' });
    await page.getByText('Now with another sentence.').waitFor();
    // Only the order is another one. The same is asked, and the answer is different.
    const [first = ''] = await Promise.all([cell(page, 0, 0).innerText()]);
    const config = await ada.send<{ config: { source: object } }>('GET', `${inInterface}/${pages.projects}`);
    await change(pages.projects, { source: { ...config.config.source, sort: [{ fieldId: title, direction: 'desc' }] } });
    await until(() => cell(page, 0, 0).innerText(), (now) => now !== first, 'The new order');

    // Somebody writes: it is said, and what they write stays.
    await cell(page, 0, 0).dblclick();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Half a sent');
    await change(pages.projects, { description: 'A third one.' });
    await page.getByText('This page was changed meanwhile.').waitFor();
    assert.equal(await page.getByText('A third one.').count(), 0);
    await page.keyboard.type('ence');
    await page.keyboard.press('Enter');
    await until(() => stage.records(), (all) => all.some(({ fields }) => fields[title] === 'Half a sentence'), 'What was written is saved');
    await page.getByRole('button', { name: 'Show the new version' }).click();
    await page.getByText('A third one.').waitFor();

    // The window of a record can have a page of its own, and that one changes while somebody writes in it.
    await cell(page, 1, 0).click();
    await page.keyboard.press('Space');
    const written = panel(page).getByRole('textbox', { name: 'Title' });
    await written.fill('Not finished');
    await change(pages.project, { description: 'Another one.' });
    await panel(page).getByText('This page was changed meanwhile.').waitFor();
    assert.equal(await written.inputValue(), 'Not finished');
    await panel(page).getByRole('button', { name: 'Show the new version' }).click();
    await panel(page).getByText('This page was changed meanwhile.').waitFor({ state: 'detached' });
    await until(() => stage.records(), (all) => all.some(({ fields }) => fields[title] === 'Not finished'), 'What was written there is saved, too');
    await page.keyboard.press('Escape');

    // A button of the page.
    const made = await ada.send<{ id: string; revision: number }>('POST', `/bases/${baseId}/automations`, { name: 'Say hello', draft: {
      trigger: { type: 'buttonClicked', tableId: projects.id },
      steps: [{ id: 'stpUpdate00000000', type: 'updateRecord', tableId: projects.id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [title]: { k: 'value', value: 'Hello' } } }],
    } });
    await ada.send('POST', `/bases/${baseId}/automations/${made.id}/publish`, { ifRevision: made.revision, andSwitchOn: true });
    const withButton = await publish('Greetings', { type: 'list', userFilters: [], layout: { as: 'grid', group: [], rowHeight: 'short' }, source: source([['Title']]), buttons: [{ id: 'hello', label: 'Say hello', automationId: made.id }] });
    await page.getByRole('link', { name: 'Greetings' }).click();
    await until(async () => page.url(), (now) => now.endsWith(withButton), 'The new page is open');
    const button = cell(page, 1, 1).getByRole('button', { name: 'Say hello' });
    await button.click();
    await shows(cell(page, 1, 0), 'Hello');
    await cell(page, 2, 0).click();
    await page.keyboard.press('Space');
    await panel(page).getByRole('button', { name: 'Say hello' }).click();
    await shows(cell(page, 2, 0), 'Hello');

    // Ada mentions Cem. Cem doesn't see the record in the base, so it leads to a page.
    const [record] = await stage.records();
    await ada.send('POST', `${stage.projectsApi}/records/${record?.id}/comments`, { text: `@[${guestId}] have a look`, replyTo: null });
    await page.getByRole('button', { name: /^Notifications, 1/ }).click();
    const list = page.getByRole('dialog', { name: 'Notifications' });
    await list.getByRole('button', { name: 'Mute this record' }).click();
    await page.getByText('You won\'t hear of this record any more.').waitFor();
    await list.getByRole('button', { name: /have a look/ }).click();
    await panel(page).getByRole('listitem').filter({ hasText: 'have a look' }).first().waitFor();
    assert.match(page.url(), new RegExp(`/i/${baseId}/${interfaceId}/pag\\w+/${record?.id}`));
    await panel(page).getByRole('button', { name: 'Muted' }).waitFor();
    // The only one who can be mentioned from here is who wrote something.
    await panel(page).getByLabel('Write a comment').fill('@A');
    await page.getByRole('option', { name: 'Ada Lund' }).waitFor();
    await panel(page).getByLabel('Write a comment').fill('Something half writ');

    // The page is taken back while Cem writes.
    const at = /pag\w+/.exec(page.url())?.[0] ?? '';
    await ada.send('DELETE', `${inInterface}/${at}/publish`);
    await page.getByText(/isn't available any more/).first().waitFor();
    assert.equal(await panel(page).getByLabel('Write a comment').inputValue(), 'Something half writ', 'What was begun is still there to be copied');
    await page.getByRole('button', { name: 'Close the page' }).click();
    await page.getByRole('heading', { name: 'Not found' }).waitFor();
    // And the last right.
    const { roles } = await ada.send<{ roles: { id: string; principal: { id: string } }[] }>('GET', `/bases/${baseId}/access`);
    await ada.send('DELETE', `/bases/${baseId}/access/${roles.find(({ principal }) => principal.id === guestId)?.id}`);
    await until(() => page.getByRole('navigation').getByRole('link', { name: 'Projects', exact: true }).count(), (now) => now === 0, 'The pages are gone from the side');
  },
};
