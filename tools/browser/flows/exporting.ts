import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ViewDescription } from '../../../packages/shared/src/index.ts';
import { fits } from '../stage.ts';
import type { Flow } from '../stage.ts';

/** Without the mark at the start that tells a spreadsheet program how to read it. */
const linesOf = (path: string): string[] => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').trimEnd().split('\r\n');

export const exporting: Flow = {
  name: 'a view and a whole table are saved as CSV files and only by whoever may do it', records: 60,
  async run(stage) {
    const { site } = stage;
    const page = await stage.signIn('ada', stage.projects);
    const dialog = page.getByRole('dialog', { name: /^Export "|^The file is ready/ });
    const open = async (what: RegExp): Promise<void> => {
      await page.getByRole('button', { name: what }).first().click();
      await page.getByRole('menuitem', { name: 'Export as CSV' }).click();
    };
    const [saved] = await Promise.all([page.waitForEvent('download'), (async () => {
      await open(/^More about the table Projects/);
      await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    })()]);
    assert.match(saved.suggestedFilename(), /^Projects \d{4}-\d\d-\d\d\.csv$/);
    const all = linesOf(await saved.path());
    assert.equal(all.length, 61, 'One line for the names, one for each record');
    assert.match(all[0] ?? '', /Title.*Budget/);
    await dialog.getByText(/^60 records, /).waitFor();
    // Whoever missed it gets it again.
    const [again] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('link', { name: /^Download Projects/ }).click()]);
    assert.deepEqual(linesOf(await again.path()), all);
    await dialog.getByRole('button', { name: 'Done' }).click();
    // For Excel where German is spoken: whoever works in English is offered the comma first.
    const [german] = await Promise.all([page.waitForEvent('download'), (async () => {
      await open(/^More about the table Projects/);
      assert.equal(await dialog.getByLabel('Between the columns').inputValue(), ',');
      await dialog.getByLabel('Between the columns').selectOption('Semicolon');
      await dialog.getByLabel('Numbers and dates').selectOption('As shown here');
      await dialog.getByRole('button', { name: 'Export', exact: true }).click();
    })()]);
    const shown = linesOf(await german.path());
    assert.deepEqual([shown.length, shown[0]], [61, all[0]?.replaceAll(',', ';')]);
    assert.match(shown.join('\n'), /€\d+\.\d\d;/, 'Amounts have their sign');
    await dialog.getByRole('button', { name: 'Done' }).click();

    const [first] = await stage.records();
    assert(first);
    const title = String(first.fields[stage.fieldId('Title')]);
    const config = { type: 'grid', filter: { match: 'all', items: [{ fieldId: stage.fieldId('Title'), operator: 'is', value: title }] }, sort: [], color: null, group: [], rowHeight: 'short',
      fields: [{ fieldId: stage.fieldId('Title'), hidden: false }, { fieldId: stage.fieldId('Budget'), hidden: true }] };
    const { id } = await site.ada.send<{ id: ViewDescription['id'] }>('POST', `${stage.projectsApi}/views`, { name: 'One only', personal: false, config });
    await page.goto(`${site.url}${stage.projects}/${id}`);
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole('button', { name: 'Show sidebar' }).click();
    await open(/^More about the view One only/);
    await dialog.getByText('as the view is saved').waitFor();
    await fits(page);
    const [part] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Export', exact: true }).click()]);
    const [names, ...lines] = linesOf(await part.path());
    assert.deepEqual([names?.startsWith('Title,'), names?.includes('Budget'), lines.length, lines[0]?.startsWith(title)], [true, false, 1, true], 'Only what the view shows');
    await fits(page);

    const ben = await stage.signIn('ben', stage.projects);
    await ben.getByRole('columnheader', { name: 'Title' }).waitFor();
    await ben.getByRole('button', { name: /^More about the table Projects/ }).click();
    assert.deepEqual(await ben.getByRole('menuitem').allInnerTexts(), ['Import a CSV file'], 'An editor without the right can bring records in, but not take them out');
  },
};
