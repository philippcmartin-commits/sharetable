import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { group, isSaved, publish, settingsOf } from './interfaceBuild.ts';

export const interfaceRights: Flow = {
  name: 'a page that is published, shared and taken back, who may publish it, a deleted field in it, and looking at it as somebody', records: 12,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, benId, tables: { projects } } = site;
    const { interfaceId, guestId } = await addDemoInterface(ada, new Client(site.url), site, 'viewer');
    const at = `/i/${baseId}/${interfaceId}`;
    const page = await stage.signIn('ada', at, { width: 1380, height: 900 });
    const cem = await stage.signIn('cem', at);
    const loaded: string[] = [];
    cem.on('request', (request) => { loaded.push(request.url()); });
    await cem.reload();
    await cem.getByRole('link', { name: 'Welcome' }).waitFor();

    // A new page. Cem hears of it once it is published, and not before.
    await page.getByRole('button', { name: 'New page' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: 'Records of' }).selectOption({ label: 'Projects' });
    await dialog.getByLabel('Name of the page').fill('Shelf');
    await dialog.getByRole('button', { name: 'Create' }).click();
    await page.getByText('Not published', { exact: true }).waitFor();
    const shelf = new URL(page.url()).pathname;
    const id = shelf.split('/').at(-1) ?? '';
    const asCem = new Client(site.url);
    await asCem.send('POST', '/session', { email: 'cem@example.com', password: 'nine paper kites over hills' });
    const canRead = (): Promise<boolean> => asCem.send('GET', `/bases/${baseId}/interfaces/${interfaceId}/pages/${id}`).then(() => true, () => false);
    assert.equal(await canRead(), false, 'Nobody reads what is only being built');
    assert.equal(await cem.getByRole('link', { name: 'Shelf' }).count(), 0);
    await cem.goto(`${site.url}${shelf}?build=1`);
    await cem.getByRole('heading', { name: 'Not found' }).waitFor();
    await publish(page);
    assert.equal(await canRead(), true);
    await cem.getByRole('link', { name: 'Shelf' }).click();
    await cell(cem, 0, 0).waitFor();
    assert.equal(await cem.getByRole('button', { name: 'Edit page' }).count(), 0, 'Readers have no way to the builder');

    // Who builds may lack a right that the page gives. It says so before trying.
    const inBase = `/bases/${baseId}`;
    await ada.send('PUT', `${inBase}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'interface', id: interfaceId }, role: 'creator' });
    await ada.send('PUT', `${inBase}/field-rules`, { principal: { type: 'user', id: benId }, fieldId: stage.fieldId('Status'), access: 'readOnly' });
    await (await group(page, 'Fields')).getByRole('checkbox', { name: 'Status can be changed' }).check();
    await isSaved(page);
    const ben = await stage.signIn('ben', `${shelf}?build=1`, { width: 1380, height: 900 });
    await ben.getByText('You can build this page, but somebody else has to publish it.').waitFor();
    assert(await ben.getByRole('button', { name: 'Publish', exact: true }).isDisabled());
    await (await group(ben, 'Fields')).getByRole('checkbox', { name: 'Status can be changed' }).click();
    await ben.getByText('You can build this page, but somebody else has to publish it.').waitFor({ state: 'detached' });
    await isSaved(ben);
    await ben.close();

    // Taken back: closed at once, also for somebody who is looking at it.
    await page.getByRole('button', { name: 'More about this page' }).click();
    await page.getByRole('menuitem', { name: 'Take back from readers' }).click();
    await cem.getByText('This page isn\'t available any more.').or(cem.getByRole('heading', { name: 'Not found' })).first().waitFor();
    assert.equal(await canRead(), false);
    await cem.getByRole('link', { name: 'Shelf' }).waitFor({ state: 'detached' });
    await page.getByText('Not published', { exact: true }).waitFor();

    // A field that it uses is deleted: it says where, and leads there.
    await (await group(page, 'Records')).getByRole('button', { name: 'Choose a field' }).click();
    await page.keyboard.press('Escape');
    const fields = await group(page, 'Fields');
    await fields.getByRole('checkbox', { name: 'Hours', exact: true }).waitFor();
    await isSaved(page);
    await ada.send('DELETE', `${inBase}/tables/${projects.id}/fields/${stage.fieldId('Hours')}`);
    const missing = page.getByRole('region', { name: 'What is missing' });
    await missing.getByRole('button', { name: /^Fields/ }).first().click();
    await until(() => page.evaluate('document.activeElement?.textContent ?? ""') as Promise<string>, (now) => now.startsWith('Fields'), 'The focus is where it is wrong');
    await settingsOf(page).getByRole('button', { name: 'Take it out' }).click();
    await missing.waitFor({ state: 'detached' });
    await publish(page);

    // Another role, and what it is like for that person.
    await page.getByRole('navigation').getByRole('button', { name: 'Share' }).click();
    await page.getByRole('combobox', { name: 'Role of Cem Arslan' }).selectOption('commenter');
    await page.getByRole('button', { name: 'Change role' }).click();
    await until(async () => (await ada.send<{ roles: { principal: { id: string }; role: string }[] }>('GET', `${inBase}/access`)).roles.find(({ principal }) => principal.id === guestId)?.role, (now) => now === 'commenter',
      'Cem has another role');
    await page.getByRole('button', { name: 'Done' }).click();
    await page.getByRole('button', { name: 'Look at it as somebody' }).click();
    await page.getByRole('combobox', { name: 'Person' }).selectOption({ label: 'Cem Arslan' });
    await page.getByRole('button', { name: 'Look at it', exact: true }).click();
    // The builder shows the same cells until the page has changed.
    await page.getByRole('button', { name: 'Edit page' }).or(page.getByRole('button', { name: 'Look at it as somebody' })).first().waitFor({ state: 'detached' });
    await cell(page, 0, 0).waitFor();
    assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, shelf, 'It begins at the page that was open, and nothing is built');
    assert.equal(await page.getByRole('button', { name: 'Edit page' }).count(), 0);

    const built = loaded.filter((url) => /\/(BuildScreen|PageTree|PageQuestions)-/.test(url));
    assert.deepEqual(built, [], 'Whoever only reads never downloads the builder');
    assert(loaded.some((url) => /\/InterfaceScreen-/.test(url)), 'The names of the files are as this looks for them');
  },
};
