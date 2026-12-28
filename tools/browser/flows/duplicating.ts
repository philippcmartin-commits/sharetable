import assert from 'node:assert/strict';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

interface Table { id: string; name: string; fields: { id: string; name: string }[] }
export const duplicating: Flow = {
  name: 'a field, a table and a base are copied with their values, and somebody else sees both at once', records: 60,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    const other = await stage.signIn('ben', stage.projects);
    const dialog = page.getByRole('dialog');
    const tables = async (): Promise<Table[]> => (await stage.site.ada.send<{ tables: Table[] }>('GET', `/bases/${stage.site.baseId}`)).tables;
    const rows = async (id: string) => (await stage.site.ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `/bases/${stage.site.baseId}/tables/${id}/records/query`, {})).records;

    await page.getByRole('columnheader', { name: 'Budget' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Duplicate with values', exact: true }).click();
    for (const one of [page, other]) await one.getByRole('columnheader', { name: 'Budget copy' }).waitFor();
    const heads = await page.getByRole('columnheader').allInnerTexts();
    assert.equal(heads.findIndex((text) => text.includes('Budget copy')), heads.findIndex((text) => text.includes('Budget')) + 1, 'The copy stands beside the original');
    const [budget, copied] = ['Budget', 'Budget copy'].map((name) => page.getByRole('columnheader', { name, exact: true }));
    assert(budget && copied);
    const own = (await tables()).find(({ name }) => name === 'Projects');
    const id = own?.fields.find(({ name }) => name === 'Budget copy')?.id;
    assert(own && id);
    const values = await rows(own.id);
    assert(values.some(({ fields }) => fields[id] !== null) && values.every(({ fields }) => fields[id] === fields[stage.fieldId('Budget')]), 'Every value came along');

    const ask = async (): Promise<void> => {
      await page.getByRole('button', { name: 'More about the table Projects', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Duplicate table' }).click();
    };
    await ask();
    assert.equal(await dialog.getByLabel('Name', { exact: true }).inputValue(), 'Projects copy');
    await dialog.getByText('Automations, interfaces, links to forms').waitFor();
    await dialog.getByRole('button', { name: 'Duplicate table' }).click();
    await dialog.waitFor({ state: 'detached' });
    const copy = await until(async () => (await tables()).find(({ name }) => name === 'Projects copy'), (now) => now !== undefined, 'The copy is there');
    assert(copy);
    await page.waitForURL(`**/${copy.id}**`);
    await other.getByRole('link', { name: 'Projects copy' }).waitFor();
    assert.equal((await rows(copy.id)).length, values.length);
    assert.deepEqual((await tables()).map(({ name }) => name).filter((name) => name.startsWith('Projects')), ['Projects', 'Projects copy']);

    await ask();
    await dialog.getByLabel('Name', { exact: true }).fill('projects');
    await dialog.getByRole('button', { name: 'Duplicate table' }).click();
    await dialog.getByText('There is already a table with this name').waitFor();
    await dialog.getByLabel('Name', { exact: true }).fill('Projects without');
    await dialog.getByText('With its records').click();
    await dialog.getByRole('button', { name: 'Duplicate table' }).click();
    await dialog.waitFor({ state: 'detached' });
    const empty = (await tables()).find(({ name }) => name === 'Projects without');
    assert(empty);
    assert.deepEqual([await rows(empty.id), empty.fields.length], [[], own.fields.length]);

    await other.getByRole('button', { name: 'More about the table Projects', exact: true }).click();
    assert.equal(await other.getByRole('menuitem', { name: 'Duplicate table' }).count(), 0, 'An editor is not offered a copy');

    await page.getByRole('button', { name: /^More about the base / }).click();
    await page.getByRole('menuitem', { name: 'Duplicate base' }).click();
    assert.equal(await dialog.getByLabel('Name of the new base').inputValue(), 'Productions copy');
    await dialog.getByText('These don’t come along: secrets of scripts').waitFor();
    await dialog.getByRole('button', { name: 'Duplicate base' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.waitForURL((url) => !url.pathname.includes(stage.site.baseId));
    await page.getByRole('button', { name: 'More about the base Productions copy' }).waitFor();
    await page.getByRole('link', { name: 'Projects', exact: true }).waitFor();
  },
};
