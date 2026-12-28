import assert from 'node:assert/strict';
import { Client } from '../client.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

const DORAS = 'four brown owls in rain';
export const admin: Flow = {
  name: 'users, groups and settings: a question before what can\'t be undone, and nobody undoes what others did', records: 60,
  async run(stage) {
    const { ada: owner, benId, url } = stage.site;
    const { secret } = await owner.send<{ secret: string }>('POST', '/users/invites', { email: 'dora@example.com' });
    const dora = new Client(url);
    await dora.send('POST', '/invites/accept', { secret, name: 'Dora Quist', password: DORAS });
    const { user: { id: doraId } } = await dora.send<{ user: { id: string } }>('GET', '/session');
    const { id: groupId } = await owner.send('POST', '/groups', { name: 'Makers' });
    const page = await stage.signIn('ada', '/admin/groups');
    const dialog = page.getByRole('dialog');
    const question = async (text: string | RegExp, button: string): Promise<void> => {
      await dialog.last().getByText(text).waitFor();
      await dialog.last().getByRole('button', { name: button, exact: true }).click();
    };

    // The list is older than the group by now, and then the group changes once more while the dialog is open.
    await page.getByText('0 members').waitFor();
    await owner.send('PATCH', `/groups/${groupId}`, { add: [benId] });
    await page.getByRole('button', { name: 'More about Makers' }).click();
    await page.getByRole('menuitem', { name: 'Members' }).click();
    await until(() => dialog.getByLabel(/Ben Okoye/).isChecked(), (is) => is, 'The dialog has the newest members');
    await owner.send('PATCH', `/groups/${groupId}`, { add: [doraId] });
    await dialog.getByLabel(/Ben Okoye/).uncheck();
    await dialog.getByText('Ben Okoye will be signed out and has to sign in again.').waitFor();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'detached' });
    const { groups } = await owner.send<{ groups: { userIds: string[] }[] }>('GET', '/groups');
    assert.deepEqual(groups[0]?.userIds, [doraId]);

    await page.goto(`${url}/admin/settings`);
    const reading = page.getByLabel('API tokens read');
    await reading.fill('');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByText(/^Enter a whole number from 0 to/).waitFor();
    assert(await reading.evaluate((input) => input.matches(':focus')), 'What is wrong has the focus');
    await reading.fill('700');
    await page.keyboard.press('Enter');
    await page.getByText('Settings saved.').waitFor();
    assert.equal((await owner.send<{ tokenRecordsPerHour: number }>('GET', '/settings')).tokenRecordsPerHour, 700);

    // A change of groups has ended the session.
    await dora.send('POST', '/session', { email: 'dora@example.com', password: DORAS });
    await page.goto(`${url}/admin/users`);
    await page.getByRole('button', { name: 'Invite someone' }).click();
    await dialog.getByLabel('Email').fill('emil@example.com');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog', { name: 'Invite for emil@example.com' }).waitFor();
    assert.equal(await dialog.count(), 1, 'The form is still open below the link');
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await page.getByRole('button', { name: 'Withdraw the invite for emil@example.com' }).click();
    await question('The link stops working.', 'Withdraw');
    await page.getByText('Nobody has an open invite.').waitFor();
    await page.getByRole('button', { name: 'More about Dora Quist' }).click();
    await page.getByRole('menuitem', { name: 'Open sessions' }).click();
    await dialog.getByRole('button', { name: /^End the session of Dora Quist: / }).click();
    await question(/^Dora Quist will be signed out there/, 'End session');
    await dialog.getByText('No open sessions.').waitFor();

    // Nobody here has an authenticator app, so the answer of the server is changed on its way.
    await page.route('**/api/v1/users', async (route) => {
      const answer = await route.fetch();
      const { users } = await answer.json() as { users: object[] };
      await route.fulfill({ response: answer, json: { users: users.map((user) => ({ ...user, secondFactor: true })) } });
    });
    await page.reload();
    await page.getByRole('button', { name: 'More about Dora Quist' }).click();
    await page.getByRole('menuitem', { name: 'Remove second factor' }).click();
    await question(/the password alone is enough to sign in.*Dora Quist will be signed out/, 'Cancel');

    await owner.send('PUT', '/installation-permissions', { principal: { type: 'user', id: doraId }, permission: 'settings.manage' });
    await page.goto(`${url}/admin/managers`);
    await page.getByRole('button', { name: /^Take ".+" away from Dora Quist$/ }).click();
    await question(/Dora Quist will be signed out and has to sign in again/, 'Cancel');
    assert.equal(await page.getByRole('button', { name: /away from Dora Quist$/ }).count(), 1);

    await page.goto(`${url}/admin/roles`);
    await page.getByRole('button', { name: 'New role' }).click();
    await dialog.getByText(/A role on a table replaces the one on its base.*also when its rank is lower/).waitFor();
  },
};
