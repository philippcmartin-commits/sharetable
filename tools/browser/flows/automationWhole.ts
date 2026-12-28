import assert from 'node:assert/strict';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { listed, settings, step } from './automation.ts';

interface Step { id: string; type: string; steps?: Step[]; branches?: { steps: Step[] }[]; by?: unknown }
const inside = (steps: readonly Step[]): string => steps.map(({ type, steps: loop, branches }) => type + (loop ? `[${inside(loop)}]` : branches ? `[${branches.map((one) => inside(one.steps)).join('|')}]` : '')).join(' ');
export const automationWhole: Flow = {
  name: 'steps are dragged, moved into a group, copied and sorted, and a whole automation is duplicated, renamed and put into a section', records: 5,
  async run(stage) {
    const { site: { ada, baseId, tables: { projects } } } = stage;
    const at = (id: string): string => `stp${id.padEnd(14, 'x')}`;
    const made = await ada.send<{ id: string }>('POST', `/bases/${baseId}/automations`, { name: 'Order', draft: {
      trigger: { type: 'recordCreated', tableId: projects.id },
      steps: [
        { id: at('find'), type: 'findRecords', description: 'All of them', tableId: projects.id, by: { kind: 'conditions', filter: { match: 'all', items: [] } }, limit: 10 },
        { id: at('create'), type: 'createRecord', description: 'A new one', tableId: projects.id, fields: {}, uniqueBy: [], whenExists: 'addOnly' },
        { id: at('repeat'), type: 'repeat', description: 'Each one', items: { k: 'ref', from: at('find'), path: ['records'] }, steps: [] },
      ],
    } });
    const now = async (): Promise<string> => inside((await ada.send<{ draft: { steps: Step[] } }>('GET', `/bases/${baseId}/automations/${made.id}`)).draft.steps);
    const page = await stage.signIn('ada', `/${baseId}/automations/${made.id}`);
    await step(page, 'A new one').waitFor();
    assert.equal(await now(), 'findRecords createRecord repeat[]');

    await step(page, 'A new one').dragTo(page.getByRole('button', { name: 'Add a step at the beginning' }));
    await until(now, (is) => is === 'createRecord findRecords repeat[]', 'The step was dragged to the beginning');
    // A group stays the last one: no place takes it, so nothing changes.
    await step(page, 'Each one').dragTo(page.getByRole('button', { name: 'Add a step at the beginning' }));
    await page.getByRole('button', { name: 'More about step 1', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Move to…' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('In 3 Each one: at the beginning').click();
    await dialog.getByRole('button', { name: 'Move', exact: true }).click();
    await until(now, (is) => is === 'findRecords repeat[createRecord]', 'It is inside of the group, and the group didn\'t move');

    // Inside of a repeating group there can't be another one, and the menu says so.
    await page.getByRole('button', { name: /^Add a step in 2 Each one: after/ }).click();
    const again = page.getByRole('menuitem', { name: /^Repeat for each/ });
    assert.equal(await again.getAttribute('aria-disabled') ?? String(await again.isDisabled()), 'true');
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Add a step after 1 All of them' }).click();
    await page.getByRole('menuitem', { name: 'Sort a list' }).click();
    await settings(page).getByRole('button', { name: /^Which list/ }).click();
    const list = page.getByRole('dialog', { name: 'Value from the automation' });
    await list.getByRole('option', { name: /^Step 1/ }).click();
    await list.getByRole('option', { name: /^The records found/ }).click();
    await until(now, (is) => is === 'findRecords sortList repeat[createRecord]', 'The new step is between them');

    await page.getByRole('button', { name: 'More about this automation' }).click();
    await page.getByRole('menuitem', { name: 'Runs at the same time' }).click();
    await dialog.getByLabel('At most').fill('4');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await until(async () => (await ada.send<{ parallelRuns: number }>('GET', `/bases/${baseId}/automations/${made.id}`)).parallelRuns, (is) => is === 4, 'Four at the same time are saved');

    await page.getByRole('button', { name: 'More about Order', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await page.getByRole('heading', { level: 1, name: /^Order .+/ }).waitFor();
    const copy = await page.getByRole('heading', { level: 1 }).innerText();
    await page.getByRole('button', { name: `More about ${copy}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Name, description, section' }).click();
    await dialog.getByLabel('Name').fill('Order again');
    await dialog.getByLabel('Section').fill('Tidying');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('heading', { level: 1, name: 'Order again' }).waitFor();
    await page.getByRole('region', { name: 'Tidying' }).getByRole('link', { name: /^Order again/ }).waitFor();
    assert.deepEqual([(await listed(stage, 'Order again'))?.section, (await listed(stage, 'Order'))?.section], ['Tidying', '']);
    const read = await ada.send<{ draft: { steps: Step[] } }>('GET', `/bases/${baseId}/automations/${(await listed(stage, 'Order again'))?.id ?? ''}`);
    assert.equal(inside(read.draft.steps), 'findRecords sortList repeat[createRecord]');
    assert.equal(read.draft.steps.some(({ id }) => id === at('find')), false, 'The copy has steps of its own');
  },
};
