import assert from 'node:assert/strict';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { listed, saved, settings, step } from './automation.ts';

const NAME = 'Set budgets';
const at = (id: string): string => `stp${id.padEnd(14, 'x')}`;
interface Run { id: string; status: string; version: number }
/** Copies the notes of each project into its budget. The notes of the third one are no number, so it fails there. */
async function setBudgets(stage: Stage): Promise<{ id: string; third: string }> {
  const { site: { ada, baseId, tables: { projects } }, projectsApi } = stage;
  const [title, notes, budget] = [stage.fieldId('Title'), stage.fieldId('Notes'), stage.fieldId('Budget')];
  const before = await stage.records();
  await ada.send('PATCH', `${projectsApi}/records`, { records: before.map(({ id }, index) => ({ id, fields: { [notes]: index === 2 ? 'a lot' : '250' } })) });
  const made = await ada.send<{ id: string; revision: number }>('POST', `/bases/${baseId}/automations`, { name: NAME, draft: {
    trigger: { type: 'recordCreated', tableId: projects.id },
    steps: [
      { id: at('find'), type: 'findRecords', description: '', tableId: projects.id, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: notes, operator: 'isNotEmpty' }] } }, limit: 10 },
      { id: at('each'), type: 'repeat', description: '', items: { k: 'ref', from: at('find'), path: ['records'] }, steps: [
        { id: at('budget'), type: 'updateRecord', description: 'Write the budget', tableId: projects.id, recordId: { k: 'item', loop: at('each'), path: ['id'] },
          fields: { [budget]: { k: 'item', loop: at('each'), path: ['cells', notes] } } },
      ] },
    ],
  } });
  await ada.send('POST', `/bases/${baseId}/automations/${made.id}/publish`, { ifRevision: made.revision, andSwitchOn: true });
  return { id: made.id, third: String(before[2]?.fields[title]) };
}
const begin = (stage: Stage, title: string): Promise<unknown> => stage.site.ada.send('POST', `${stage.projectsApi}/records`, { records: [{ fields: { [stage.fieldId('Title')]: title } }] });

export const automationRuns: Flow = {
  name: 'an automation fails, the inbox says so, its run shows where and why, and after the repair it runs again', records: 5,
  async run(stage) {
    const { site: { ada, baseId } } = stage;
    const { id, third } = await setBudgets(stage);
    const runs = async (): Promise<Run[]> => (await ada.send<{ runs: Run[] }>('GET', `/bases/${baseId}/runs?automationId=${id}`)).runs;
    const page = await stage.signIn('ada', stage.projects);
    await begin(stage, 'Winter booklet');
    await until(async () => (await listed(stage, NAME))?.lastRun?.status, (now) => now === 'failed', 'The run has failed');

    await page.getByRole('button', { name: 'Notifications, 1 unread' }).click();
    await page.getByRole('button', { name: `Automation "${NAME}" failed` }).click();
    const run = page.getByRole('article', { name: `Run of ${NAME}` });
    await run.getByRole('alert').getByText('Step 2.1 Write the budget, entry 3').waitFor();
    await page.getByRole('button', { name: 'Notifications', exact: true }).waitFor();
    const address = page.url();
    assert.match(address, /\/automations\/wfl\w{14}\/runs\/run\w{14}$/, 'The run has an address of its own');
    await run.getByRole('region', { name: 'What started it' }).getByRole('link', { name: 'Winter booklet' }).waitFor();

    // The entry that failed is the first one of the list, and what went in stands there with the names of the fields.
    await run.getByRole('alert').getByRole('button', { name: 'Show the step' }).click();
    const entries = run.getByRole('list', { name: 'Choose an entry' }).getByRole('button', { name: /^\d/ });
    assert.match(await entries.first().innerText(), new RegExp(`^3 ${third}\\s+Failed`));
    assert.equal(await entries.count(), 3, 'It stopped at the third one');
    await run.getByRole('region', { name: 'What went in' }).getByText('a lot').waitFor();
    assert.equal(await run.getByText(/\b(fld|tbl|rec|stp)\w{14}\b/).count(), 0, 'No ID stands on the page');

    // From here to the step in the editor, and the repair.
    await run.getByRole('button', { name: 'Open the automation' }).click();
    await settings(page).getByRole('heading', { name: 'Change a record' }).waitFor();
    const budget = settings(page).getByRole('textbox', { name: 'Budget', exact: true });
    await budget.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('400');
    await saved(page);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByText('On. What you see here is what runs.').waitFor();
    await step(page, 'Write the budget').waitFor();

    await page.goBack();
    await run.getByRole('button', { name: 'Run again' }).click();
    const dialog = page.getByRole('dialog', { name: 'Run again?' });
    await dialog.getByText('Version 2 runs, because that is the published one now. This run was version 1.').waitFor();
    await dialog.getByText('Projects: it changes records').waitFor();
    await dialog.getByRole('button', { name: 'Run with real data' }).click();
    await run.getByRole('status').getByText('Worked').waitFor();
    assert.notEqual(page.url(), address, 'The new run is open');
    await run.getByRole('link', { name: 'an earlier run' }).waitFor();
    const changed = (await stage.records()).filter((one) => one.fields[stage.fieldId('Budget')] === 400);
    assert.equal(changed.length, 5, 'All five have the new budget');

    // The open list follows by itself, but no row moves away under the pointer.
    const list = page.getByRole('region', { name: `Runs of ${NAME}` });
    const rows = list.getByRole('list', { name: 'Runs' }).getByRole('listitem');
    await until(() => rows.count(), (now) => now === 2, 'Both runs are in the list');
    await rows.first().hover();
    await begin(stage, 'Spring poster');
    await until(async () => (await runs()).filter(({ status }) => status === 'succeeded').length, (now) => now === 2, 'A third run is over');
    await list.getByRole('button', { name: '1 new' }).waitFor();
    assert.equal(await rows.count(), 2, 'The rows stay while the pointer is on them');
    await list.getByRole('button', { name: '1 new' }).click();
    await until(() => rows.first().innerText(), (now) => now.includes('Spring poster'), 'The new one is on top');
    await list.getByLabel('Which runs').selectOption({ label: 'Failed or interrupted' });
    await until(() => rows.allInnerTexts(), (now) => now.length === 1 && now[0]?.includes('Winter booklet') === true, 'Only the one that failed is left');

    // On a small screen the list and the run take turns, and nothing sticks out.
    const small = await stage.signIn('ada', new URL(address).pathname, { width: 390, height: 800 });
    await small.getByRole('article').getByRole('button', { name: 'Show the step' }).click();
    await small.getByText('What went in').waitFor();
    await fits(small);
    await small.getByRole('link', { name: 'All runs in this list' }).click();
    await small.getByRole('list', { name: 'Runs' }).getByRole('link').first().waitFor();
    await fits(small);
  },
};
