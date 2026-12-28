import assert from 'node:assert/strict';
import type { AccessAnswer } from '../../../packages/shared/src/index.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const access: Flow = {
  name: 'who may do what: rules are saved as they are shown, and nothing changes or stays unseen in silence', records: 60,
  async run(stage) {
    const { ada: owner, baseId, workspaceId, benId, tables } = stage.site;
    const rules = (): Promise<AccessAnswer> => owner.send<AccessAnswer>('GET', `/bases/${baseId}/access`);
    const page = await stage.signIn('ada', `/${baseId}/access`);
    const dialog = page.getByRole('dialog');
    const tab = (name: string): Promise<void> => page.getByRole('navigation', { name: 'Access sections' }).getByRole('button', { name }).click();
    const save = dialog.getByRole('button', { name: 'Save rule' });

    // Another role can sign people out, so it is asked first.
    const role = page.getByRole('row', { name: /Ben Okoye/ }).getByRole('combobox');
    await role.selectOption({ label: 'Viewer' });
    await dialog.getByText('If Ben Okoye loses a right by this, they will be signed out and have to sign in again.').waitFor();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.equal((await rules()).roles.find(({ principal }) => principal.id === benId)?.role, 'editor');
    // What is given elsewhere shows without loading the page again, also what counts from the workspace.
    await tab('Separate');
    await owner.send('PUT', `/workspaces/${workspaceId}/permissions`, { principal: { type: 'user', id: benId }, scope: { level: 'workspace', id: workspaceId }, permission: 'export' });
    await page.getByRole('row', { name: /Ben Okoye.*Export.*From the workspace/ }).waitFor();

    // Enter right after the last letter, with nothing in the other condition.
    await tab('Record');
    await page.getByRole('button', { name: /^New (record|field) rule/ }).click();
    await dialog.getByLabel('Table').selectOption({ label: 'Projects' });
    await dialog.getByLabel('Records', { exact: true }).selectOption('filter');
    await save.click();
    await dialog.getByRole('alert').getByText('The filter has no condition yet').waitFor();
    for (const at of [0, 1]) { await dialog.getByRole('button', { name: 'Condition', exact: true }).click(); await dialog.getByRole('group', { name: 'Value' }).nth(at).waitFor(); }
    const value = (at: number) => dialog.getByRole('group', { name: 'Value' }).nth(at).getByRole('textbox');
    await value(0).pressSequentially('Harbour');
    await page.keyboard.press('Enter');
    await dialog.getByRole('alert').getByText('Enter a text.').waitFor();
    await until(() => value(1).evaluate((input) => input.matches(':focus')), (is) => is, 'The empty value has the focus');
    assert.equal((await rules()).recordRules.length, 0);
    await page.keyboard.type('poster');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'detached' });
    const saved = (await rules()).recordRules[0]?.records;
    assert.deepEqual(saved && typeof saved === 'object' && saved.items.map((item) => 'value' in item && item.value), ['Harbour', 'poster']);

    // A second rule for the same people would take the place of the first one.
    const second = async (): Promise<void> => { await page.getByRole('button', { name: /^New (record|field) rule/ }).click(); };
    await second();
    await dialog.getByLabel('Table').selectOption({ label: 'Projects' });
    await save.click();
    await dialog.getByText('There is already a rule for Everyone on Projects').waitFor();
    await dialog.getByRole('button', { name: 'Back' }).click();
    assert.equal(await dialog.getByLabel('Table').inputValue(), tables.projects.id);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.deepEqual((await rules()).recordRules[0]?.records, saved);
    await owner.send('PUT', `/bases/${baseId}/field-rules`, { principal: { type: 'everyone' }, fieldId: stage.fieldId('Budget'), access: 'hidden' });
    await tab('Field');
    await page.getByRole('row', { name: /Budget/ }).waitFor();
    await second();
    await dialog.getByLabel('Table').selectOption({ label: 'Projects' });
    await dialog.getByLabel('Field').selectOption({ label: 'Budget' });
    await dialog.getByLabel('Access').selectOption('readOnly');
    await save.click();
    await dialog.getByText('There is already a rule for Everyone on Budget: Hidden. Replace it with Read only?').waitFor();
    await dialog.getByRole('button', { name: 'Replace' }).click();
    await until(async () => (await rules()).fieldRules[0]?.access, (now) => now === 'readOnly', 'The rule is replaced');

    // While the newest state can't be fetched, the list stays, with a word about it.
    await page.route(`**/bases/${baseId}/access`, (route) => route.abort());
    await owner.send('PUT', `/bases/${baseId}/field-rules`, { principal: { type: 'everyone' }, fieldId: stage.fieldId('Hours'), access: 'hidden' });
    await page.getByText('What you see may be out of date.').waitFor();
    await page.getByRole('row', { name: /Budget/ }).waitFor();
    await page.unroute(`**/bases/${baseId}/access`);
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('row', { name: /Hours/ }).waitFor();
    assert.equal(await page.getByText('What you see may be out of date.').count(), 0);

    // An answer that comes late belongs to somebody else by now.
    await tab('Check');
    let isSlow = true;
    const late = Promise.withResolvers<void>();
    await page.route('**/access/explain', async (route) => { if (isSlow) await late.promise; await route.continue(); });
    await page.getByLabel('Person').selectOption({ label: 'Ben Okoye' });
    await page.getByRole('button', { name: 'Check access' }).click();
    await page.getByLabel('Person').selectOption({ label: 'Ada Lund' });
    const answered = page.waitForResponse('**/access/explain');
    isSlow = false;
    late.resolve();
    await (await answered).finished();
    await page.waitForTimeout(150);
    assert.equal(await page.getByRole('region', { name: 'Result' }).count(), 0, 'The answer for one person shows for another');
    await page.getByRole('button', { name: 'Check access' }).click();
    await page.getByText('What Ada Lund may do').waitFor();

    // Who may manage the base only is told that there is more.
    await owner.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, role: 'owner' });
    const ben = await stage.signIn('ben', `/${baseId}/access`);
    await ben.getByText('You can\'t see who has access from the workspace.').waitFor();
  },
};
