import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { stepAt, totpCode } from '../../../packages/server/src/accounts/totp.ts';
import type { CreatedTable } from '../../../packages/shared/src/index.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const CLEO = { email: 'cleo@example.com', name: 'Cleo Varga', password: 'nine paper kites over hills' } as const;

async function portal({ site: { ada, baseId } }: Stage): Promise<string> {
  const inBase = `/bases/${baseId}`;
  const jobs = await ada.send<CreatedTable>('POST', `${inBase}/tables`, { name: 'Jobs', fields: ['Job', 'Customer'].map((name) => ({ name, type: 'text', options: {} })) });
  const [job, customer] = jobs.fieldIds as [string, string];
  await ada.send('POST', `${inBase}/tables/${jobs.id}/records`, { records: ['Acme', 'Bolt'].map((name) => ({ fields: { [job]: `Roof of ${name}`, [customer]: name } })) });
  const { id } = await ada.send<{ id: string }>('POST', `${inBase}/interfaces`, { name: 'Client portal', description: '' });
  const page = await ada.send<{ id: string; revision: string }>('POST', `${inBase}/interfaces/${id}/pages`, { name: 'Your jobs', draft: {
    type: 'list', description: '', userFilters: [], buttons: [], layout: { as: 'grid', group: [], rowHeight: 'short' },
    source: { tableId: jobs.id, filter: null, sort: [], fields: [job, customer].map((fieldId) => ({ fieldId, editable: false })), allowCreate: false, allowDelete: false, allowComments: true, detailPageId: null },
  } });
  await ada.send('POST', `${inBase}/interfaces/${id}/pages/${page.id}/publish`, { ifRevision: page.revision });
  return `/i/${baseId}/${id}`;
}
/** The alphabet of RFC 4648, as the page shows the key. */
function keyOf(text: string): Buffer {
  const bits = [...text.replace(/\s/g, '')].map((letter) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)));
}
const picture = async (page: Page, name: string): Promise<void> => { const folder = process.env['TOASTABLE_PICTURES']; if (folder) await page.screenshot({ path: join(folder, `${name}.png`) }); };

export const clientAccount: Flow = {
  name: 'the team sets up the account of a client, who chooses a password, needs an authenticator app, and sees only what is theirs', records: 5,
  async run(stage) {
    const at = await portal(stage);
    const page = await stage.signIn('ada', '/admin/settings');
    await page.getByRole('checkbox', { name: 'Second factor for clients' }).check();
    await page.getByRole('button', { name: 'Save' }).first().click();
    await until(async () => (await stage.site.ada.send<{ secondFactorOutside: boolean }>('GET', '/settings')).secondFactorOutside, (now) => now, 'The setting is saved');
    await picture(page, 'client-setting');

    await page.goto(`${stage.site.url}${at}`);
    await page.getByRole('main').getByRole('button', { name: 'Share' }).click();
    const share = page.getByRole('dialog', { name: 'Share Client portal' });
    await share.getByRole('textbox', { name: 'Email' }).fill(CLEO.email);
    await share.getByRole('checkbox', { name: 'Set up the account for them now' }).check();
    await share.getByRole('checkbox', { name: 'They see only what is theirs' }).check();
    await share.getByLabel('Name of the group').fill('Acme');
    await share.getByRole('combobox', { name: 'What they see of Jobs' }).selectOption({ label: 'Only records where …' });
    await share.getByRole('button', { name: 'Condition', exact: true }).click();
    await share.getByRole('combobox', { name: 'Field' }).selectOption({ label: 'Customer' });
    await share.getByRole('combobox', { name: 'Condition', exact: true }).selectOption({ label: 'is' });
    await share.getByRole('textbox', { name: 'Value' }).fill('Acme');
    await share.getByRole('button', { name: 'Set up the account' }).click();
    await share.getByText('Write the name of the person.').waitFor();
    await share.getByLabel('Name of the person').fill(CLEO.name);
    await picture(page, 'client-share');
    await share.getByRole('button', { name: 'Set up the account' }).click();
    const made = page.getByRole('dialog', { name: `Invite for ${CLEO.email}` });
    const link = await made.getByRole('textbox').inputValue();
    await made.getByRole('button', { name: 'Close' }).last().click();
    await share.getByRole('region', { name: 'Open invites' }).getByText(`${CLEO.name}, ${CLEO.email}`).waitFor();
    await page.goto(`${stage.site.url}/admin/users`);
    const row = page.getByRole('row').filter({ hasText: CLEO.email });
    await row.getByText('Waits for a password').waitFor();
    await picture(page, 'client-users');

    const phone = await stage.page({ width: 375, height: 760 });
    await phone.goto(link);
    await phone.getByRole('heading', { name: 'You are invited to “Client portal”' }).waitFor();
    assert.equal(await phone.getByLabel('Your name').inputValue(), CLEO.name);
    await picture(phone, 'client-phone-1');
    await phone.getByLabel('Password').fill(CLEO.password);
    await phone.getByRole('button', { name: 'Save password' }).click();
    await phone.getByRole('heading', { name: 'One more step' }).waitFor();
    await picture(phone, 'client-phone-1b');
    await phone.getByRole('button', { name: 'Set up an authenticator app' }).click();
    const key = keyOf(await phone.locator('code').first().innerText());
    await fits(phone);
    await picture(phone, 'client-phone-2');
    assert.equal(await phone.getByText('Roof of Acme').count(), 0, 'Nothing is shown before');
    const code = (ahead = 0): string => totpCode(key, stepAt(new Date()) + ahead);
    await phone.getByRole('textbox', { name: 'Code' }).fill(code());
    await phone.getByRole('button', { name: 'Turn on' }).click();
    await picture(phone, 'client-phone-3');
    await phone.getByRole('checkbox').check();
    await phone.getByRole('button', { name: /Done|Continue|Go on/ }).click();
    await phone.getByText('Roof of Acme').first().waitFor();
    assert.equal(await phone.getByText('Roof of Bolt').count(), 0);
    await picture(phone, 'client-phone-4');

    // Another day, another device: the password alone isn't enough.
    const laptop = await stage.page();
    await laptop.goto(stage.site.url);
    await laptop.getByLabel('Email').fill(CLEO.email);
    await laptop.getByLabel('Password').fill(CLEO.password);
    await laptop.getByRole('button', { name: 'Sign in' }).click();
    await laptop.getByRole('textbox', { name: 'Code' }).fill(code(1));
    await laptop.getByRole('button', { name: 'Sign in' }).click();
    await laptop.getByText('Roof of Acme').first().waitFor();
    assert.equal(await laptop.getByText('Roof of Bolt').count(), 0);

    await page.reload();
    await row.getByText('Active').waitFor();
    await row.getByRole('cell', { name: 'On', exact: true }).waitFor();
  },
};
