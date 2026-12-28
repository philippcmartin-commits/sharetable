import assert from 'node:assert/strict';
import { fits, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

interface Made { id: string; fieldIds: string[] }

export const overview: Flow = {
  name: 'Ada sees what is in her bases, sorts them, opens one, and looks again on a phone. Ben has nothing to see there', records: 60,
  async run(stage) {
    const { ada, workspaceId, baseId } = stage.site;
    // A second base with 3 records in one table and 1 in the other.
    const { id: other } = await ada.send<{ id: string }>('POST', `/workspaces/${workspaceId}/bases`, { name: 'Archive', timeZone: 'Europe/Berlin' });
    for (const [name, count] of [['Few', 1], ['Many', 3]] as const) {
      const table = await ada.send<Made>('POST', `/bases/${other}/tables`, { name, fields: [{ name: 'Name', type: 'text', options: {} }] });
      await ada.send('POST', `/bases/${other}/tables/${table.id}/records`, { records: Array.from({ length: count }, (_, index) => ({ fields: { [table.fieldIds[0] ?? '']: `Invented ${index}` } })) });
    }
    const { workspaces } = await until(() => ada.send<{ isCounting: boolean; workspaces: { bases: { id: string; content: { records: number } | null }[] }[] }>('GET', '/overview'), ({ isCounting }) => !isCounting, 'The server still counts');
    const demo = workspaces[0]?.bases.find(({ id }) => id === baseId)?.content?.records ?? 0;
    assert.ok(demo > 60);

    const page = await stage.signIn('ada');
    await page.getByRole('link', { name: 'Overview' }).click();
    await page.getByRole('heading', { name: 'Overview', level: 1 }).waitFor();
    const sums = page.getByLabel('All together');
    await until(() => sums.innerText(), (text) => text.includes((demo + 4).toLocaleString('en-GB')) && text.includes('Bases\n2\n'), `Expected 2 bases with ${demo + 4} records`);

    const table = page.getByRole('region', { name: 'Bases' }).getByRole('table').first();
    const names = () => table.getByRole('rowheader').getByRole('link').allInnerTexts();
    assert.deepEqual(await names(), ['Productions', 'Archive'], 'Most records first');
    await table.getByRole('button', { name: 'Name' }).click();
    assert.deepEqual(await names(), ['Archive', 'Productions']);
    assert.equal(await table.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort'), 'ascending');
    await table.getByRole('img', { name: /changes in the last 30 days, most on/ }).first().waitFor();

    // Opened with the keyboard.
    await table.getByRole('button', { name: 'Details of Archive' }).press('Enter');
    const inside = page.getByRole('table', { name: 'Tables of Archive' });
    await inside.waitFor();
    assert.deepEqual(await inside.getByRole('link').allInnerTexts(), ['Many', 'Few'], 'The largest first');
    assert.match(await page.getByRole('region', { name: 'Who changed something' }).innerText(), /Ada/);

    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await fits(page);
    await page.getByLabel('Sort by').selectOption('records');
    assert.deepEqual((await names()).filter((name) => ['Productions', 'Archive'].includes(name)), ['Productions', 'Archive']);
    await page.setViewportSize({ width: 1380, height: 860 });
    await inside.getByRole('link', { name: 'Many' }).click();
    await page.waitForURL(new RegExp(`/${other}/tbl`));

    // From the menu of a workspace, only that one.
    await page.goto(stage.site.url);
    await page.getByRole('button', { name: 'More about Studio North' }).click();
    await page.getByRole('menuitem', { name: 'Overview' }).click();
    await page.waitForURL(new RegExp(`/overview/${workspaceId}$`));
    await sums.waitFor();
    assert.equal(await page.getByRole('region', { name: 'Whole server' }).count(), 0);

    // Ben edits the base, but doesn't manage it.
    const ben = await stage.signIn('ben');
    assert.equal(await ben.getByRole('link', { name: 'Overview' }).count(), 0);
    await ben.goto(`${stage.site.url}/overview`);
    await ben.getByText('Nothing to show here').waitFor();
    await ben.getByText('1 more base that you don’t see completely').waitFor();
    assert.doesNotMatch(await ben.getByRole('main').innerText(), /Productions|Archive/);
  },
};
