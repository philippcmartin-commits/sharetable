import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { saved, settings, step } from './automation.ts';

const RUN = 'runxxxxxxxxxxxxxx';
const STEP = 'stpscriptxxxxxxxx';
const SCRIPT = `const table = base.getTable('Projects');
const query = await table.selectRecordsAsync({ fields: ['Budget'] });
output.set('total', query.records.length);`;
interface Answer { status: string; console: string; error: string | null }
/** Stands in for the part of the server that runs scripts: what a test answers, one after the other. The last one stays. */
async function answerTests(page: Page, definition: object, answers: Answer[]): Promise<void> {
  await page.route('**/automations/*/test', (route) => route.fulfill({ json: { runId: RUN } }));
  await page.route(`**/runs/${RUN}`, (route) => {
    const [now = answers[0]] = answers.length > 1 ? answers.splice(0, 1) : answers;
    const [startedAt, finishedAt] = ['2027-01-01T10:00:00.000Z', now?.status === 'running' ? null : '2027-01-01T10:00:02.400Z'];
    return route.fulfill({ json: { id: RUN, status: now?.status, isTest: true, onlyStep: STEP, error: null, startedAt, finishedAt, definition,
      steps: [{ path: STEP, stepId: STEP, input: null, output: null, startedAt, finishedAt, ...now }] } });
  });
}
/** Types, and takes what is offered with Enter once it stands in the list. */
async function write(page: Page, typed: string, offered: string): Promise<void> {
  await page.keyboard.type(typed);
  await page.getByRole('option', { name: offered, selected: true }).waitFor();
  // The list ignores Enter for a moment, so that nobody chooses something that has just come up.
  await page.waitForTimeout(120);
  await page.keyboard.press('Enter');
}

export const scriptCode: Flow = {
  name: 'a script is written with completion and only the keyboard, a wrong name is marked and corrected, a test shows its line, and the draft is saved', records: 5,
  async run(stage: Stage) {
    const { site: { ada, baseId, tables: { projects } } } = stage;
    const draft = { trigger: { type: 'recordCreated', tableId: projects.id }, steps: [{ id: STEP, type: 'runScript', description: 'Count', code: '', inputs: {}, secretNames: [], outputs: [{ name: 'total', type: 'number' }] }] };
    const made = await ada.send<{ id: string }>('POST', `/bases/${baseId}/automations`, { name: 'Counting', draft });
    const code = async (): Promise<string | undefined> => (await ada.send<{ draft: { steps: { code: string }[] } }>('GET', `/bases/${baseId}/automations/${made.id}`)).draft.steps[0]?.code;
    const page = await stage.signIn('ada', `/${baseId}/automations/${made.id}`);
    await step(page, 'Count').click();
    await settings(page).getByRole('button', { name: 'Open the code' }).focus();
    await page.keyboard.press('Enter');
    const [text, view] = [page.getByRole('textbox', { name: /^Code of the script/ }), page.getByRole('dialog', { name: '1 Count' })];
    const isInCode = (): Promise<unknown> => until(() => page.evaluate('document.activeElement?.shadowRoot?.activeElement?.role'), (now) => now === 'textbox', 'The code has the focus');
    await isInCode();

    await write(page, 'const table = base.getTable(\'Pro', 'Projects');
    await page.keyboard.type('\');\nconst query = await table.');
    await write(page, 'sel', 'selectRecordsAsync');
    await write(page, '({ fields: [\'', 'Title');
    await page.keyboard.type('\'] });\noutput.set(\'');
    await write(page, '', 'total');
    await page.keyboard.type('\', query.');
    await write(page, 'rec', 'records');
    await page.keyboard.type('.length);');
    await until(code, (now) => now === SCRIPT.replace('Budget', 'Title'), 'The names were taken over, with one pair of quotes each');

    // The name of the field is made wrong, and the list of problems puts it right.
    await page.keyboard.press('ArrowUp');
    for (const key of ['End', ...Array.from({ length: 6 }, () => 'ArrowLeft'), ...Array.from({ length: 5 }, () => 'Backspace')]) await page.keyboard.press(key);
    await page.keyboard.type('Budgte');
    await until(() => view.locator('.cm-lintRange-error').allInnerTexts(), (now) => now.join('') === '\'Budgte\'', 'The wrong name is marked');
    await view.getByRole('button', { name: '1 problem' }).waitFor();
    await page.keyboard.press('ControlOrMeta+Shift+M');
    await view.getByText('The table "Projects" has no field "Budgte". Did you mean "Budget"?').first().waitFor();
    await page.keyboard.press('c');
    await view.getByText('No problems found').waitFor();
    await page.keyboard.press('Escape');
    await until(code, (now) => now === SCRIPT, 'The right name is saved');

    await answerTests(page, { ...draft, steps: [{ ...draft.steps[0], code: SCRIPT }] }, [
      { status: 'running', console: 'Reading', error: null },
      { status: 'failed', console: 'Reading\n[warning] Only five', error: 'Error: Too few (line 2, column 7)' },
    ]);
    await view.getByRole('button', { name: 'Test this step' }).click();
    const asks = page.getByRole('dialog', { name: 'Test step 1 Count' });
    await asks.getByText('it runs a script, which can change anything').waitFor();
    await asks.getByRole('button', { name: /^Record/ }).click();
    await page.getByRole('option').filter({ visible: true }).first().click();
    await asks.getByRole('button', { name: 'Test with real data' }).click();
    await view.getByText('Failed after 2.4 sec').waitFor();
    assert.deepEqual(await view.getByRole('log').locator('p').allInnerTexts(), ['Reading', 'Warning Only five', 'Error: Too few']);
    assert.deepEqual(await view.locator('.cm-wrongLine').allInnerTexts(), [SCRIPT.split('\n')[1]]);
    await view.getByRole('button', { name: 'Go to line 2' }).click();
    await isInCode();
    await page.keyboard.type('\n');
    await until(() => view.locator('.cm-wrongLine').count(), (now) => now === 0, 'Whoever changes the line has seen it');
    await page.keyboard.press('ControlOrMeta+z');

    // The first Escape only lets Tab out of the code, the second one closes the window.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate('document.activeElement.type'), 'checkbox', 'Tab has left the code');
    await text.focus();
    await page.keyboard.press('Escape');
    assert.equal(await view.isVisible(), true, 'It is still open');
    await page.keyboard.press('Escape');
    await view.waitFor({ state: 'detached' });
    await saved(page);
    assert.equal(await code(), SCRIPT);
    // One "Undo" of the automation takes back everything that was written in the window.
    await page.keyboard.press('ControlOrMeta+z');
    await until(code, (now) => now === '', 'The step is empty again');
    await page.keyboard.press('ControlOrMeta+y');
    await until(code, (now) => now === SCRIPT, 'And the script is back');

    // On a phone the three parts are behind each other.
    await page.setViewportSize({ width: 360, height: 740 });
    await settings(page).getByRole('button', { name: 'Open the code' }).click();
    await view.getByRole('tab', { name: 'Help' }).click();
    await view.getByLabel('Search the help').fill('updateRecordsAsync');
    await view.getByRole('button', { name: 'Insert the example for updateRecordsAsync' }).click();
    await until(() => view.getByRole('tab', { name: 'Code' }).getAttribute('aria-selected'), (now) => now === 'true', 'The code is shown again');
    await until(code, (now) => now?.includes('while (updates.length > 0)') === true, 'The example is in the code');
    await fits(page);
    const { width = 0 } = await view.getByRole('button', { name: 'Close', exact: true }).boundingBox() ?? {};
    assert(width > 20, 'The way out is on the screen');
  },
};
