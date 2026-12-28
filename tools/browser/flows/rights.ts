import assert from 'node:assert/strict';
import type { Locator } from 'playwright-core';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

const linkIn = async (dialog: Locator): Promise<string> => {
  const fields = await Promise.all((await dialog.getByRole('textbox').all()).map((field) => field.inputValue()));
  return [...fields, ...(await dialog.innerText()).split(/\s+/)].find((word) => word.startsWith('http')) ?? '';
};
export const rights: Flow = {
  name: 'a rule hides a field at once, and a new person can be invited', records: 60,
  async run(stage) {
    const { ada: owner, baseId, url } = stage.site;
    const ben = await stage.signIn('ben', stage.projects);
    await ben.getByRole('columnheader', { name: 'Budget' }).waitFor();
    await owner.send('PUT', `/bases/${baseId}/field-rules`, { principal: { type: 'user', id: stage.site.benId }, fieldId: stage.fieldId('Budget'), access: 'hidden' });
    await ben.getByRole('columnheader', { name: 'Budget' }).waitFor({ state: 'detached' });
    const text = await until(() => ben.getByRole('grid').innerText(), (now) => !now.includes('Budget'), 'The field is still there');
    assert(text.includes('Status'));

    const ada = await stage.signIn('ada', '/admin/users');
    await ada.getByRole('button', { name: /Invite/ }).first().click();
    await ada.getByRole('dialog').getByLabel('Email').fill('dora@example.com');
    await ada.getByRole('dialog').locator('button[type=submit]').click();
    const link = await until(() => linkIn(ada.getByRole('dialog').last()), (now) => now.includes('/invite#'), 'The dialog shows no link');
    const dora = await stage.page();
    await dora.goto(link.replace(/^https?:\/\/[^/]+/, url));
    await dora.getByLabel('Your name').fill('Dora Quist');
    for (const field of await dora.locator('input[type=password]').all()) await field.fill('four brown owls in rain');
    await dora.locator('button[type=submit]').click();
    await dora.getByRole('heading', { name: 'Workspaces' }).waitFor();
    assert.equal(await dora.getByText('Productions').count(), 0, 'Somebody new sees a base that nobody gave them');
    await dora.goto(`${url}${stage.projects}`);
    await dora.waitForTimeout(500);
    assert.equal(await cell(dora, 0, 0).count(), 0);
  },
};
