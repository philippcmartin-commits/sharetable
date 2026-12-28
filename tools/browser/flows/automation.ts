import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

/** The settings on the right. */
export const settings = (page: Page): Locator => page.getByRole('complementary', { name: 'Settings' });
export const step = (page: Page, name: string): Locator => page.locator('[data-card]').filter({ hasText: name });
export async function newAutomation(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Automations' }).getByRole('button', { name: 'New', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Name').fill(name);
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
  await page.getByRole('heading', { name, level: 1 }).waitFor();
}
export async function addStep(page: Page, where: string, kind: string): Promise<void> {
  await page.getByRole('button', { name: `Add a step ${where}`, exact: true }).click();
  await page.getByRole('menuitem', { name: kind }).click();
  await settings(page).getByRole('heading', { name: kind }).waitFor();
}
/** Walks down the picker for values, name by name. */
export async function pick(page: Page, ...names: string[]): Promise<void> {
  const list = page.getByRole('dialog', { name: 'Value from the automation' });
  for (const [index, name] of names.entries()) {
    const line = list.getByRole('option', { name: new RegExp(`^${name}(,|$)`) }).first();
    if (index < names.length - 1) await line.getByTitle(`More in ${name}`).click(); else await line.click();
  }
}
/** What the server has saved, and not only what is drawn. */
export const saved = (page: Page): Promise<string> => until(() => page.locator('[data-saving]').innerText(), (now) => now === 'Saved', 'The draft is saved');
interface Listed { id: string; name: string; state: string; lastRun: { status: string } | null; liveVersion: number | null; hasChanges: boolean; section: string }
export const listed = async (stage: Stage, name: string): Promise<Listed | undefined> =>
  (await stage.site.ada.send<{ automations: Listed[] }>('GET', `/bases/${stage.site.baseId}/automations`)).automations.find((one) => one.name === name);

const conditionOn = async (page: Page, left: () => Promise<unknown>, how: string, value: string): Promise<void> => {
  const place = settings(page);
  await place.getByRole('button', { name: 'Condition', exact: true }).click();
  await left();
  await place.getByLabel('Condition', { exact: true }).selectOption({ label: how });
  await place.getByRole('group', { name: 'Value' }).getByRole('textbox').fill(value);
};

export const automation: Flow = {
  name: 'an automation is built from nothing with find, repeat, condition and change, tested, published, and does its work', records: 40,
  async run(stage) {
    const { site: { ada }, projectsApi } = stage;
    const page = await stage.signIn('ada', stage.projects);
    const place = settings(page);
    const field = (name: string) => () => place.getByLabel('Field', { exact: true }).selectOption({ label: name });
    await page.getByRole('link', { name: 'Automations' }).click();
    await page.getByRole('heading', { name: 'No automations yet' }).waitFor();
    await newAutomation(page, 'Mark large projects');
    await page.getByRole('button', { name: /^When a record matches conditions/ }).click();
    await place.getByLabel('Table', { exact: true }).selectOption({ label: 'Projects' });
    await conditionOn(page, field('Title'), 'is', 'Start now');

    await addStep(page, 'at the beginning', 'Find records');
    await place.getByLabel('Table', { exact: true }).selectOption({ label: 'Projects' });
    await conditionOn(page, field('Budget'), '>', '10000');
    await addStep(page, 'after 1 Find records', 'Repeat for each');
    // What is missing keeps it from being published, and says where it is.
    await saved(page);
    await page.getByRole('button', { name: 'Publish and switch on' }).click();
    await page.getByText('It wasn\'t published.').waitFor();
    await step(page, 'Find records').click();
    await page.getByRole('button', { name: /^2 Repeat for each .*list/ }).click();
    await place.getByRole('button', { name: /^Which list/ }).click();
    await pick(page, 'Step 1', 'The records found');
    assert.equal(await page.getByRole('button', { name: 'Add a step after 2 Repeat for each' }).count(), 0, 'Nothing can follow a group');

    await addStep(page, 'in 2 Repeat for each: at the beginning', 'Only if');
    await conditionOn(page, async () => { await place.getByRole('button', { name: /^What is compared/ }).click(); await pick(page, 'The current entry', 'Hours'); }, '>', '200');
    await addStep(page, 'in 2.1 Only if …, Case 1: at the beginning', 'Change a record');
    await place.getByLabel('Table', { exact: true }).selectOption({ label: 'Projects' });
    await place.getByRole('button', { name: /^Which record/ }).click();
    await pick(page, 'The current entry');
    await place.getByRole('button', { name: /^Another field/ }).click();
    await page.getByRole('option', { name: 'Notes' }).click();
    const notes = place.getByRole('textbox', { name: 'Notes', exact: true });
    await notes.click();
    await page.keyboard.type('Seen by ');
    await page.keyboard.press('Alt+ArrowDown');
    // The draft is saved while the list is open, and the cursor still knows its place.
    await saved(page);
    await pick(page, 'Start', 'The record', 'Title');
    await page.keyboard.type(' today');
    await saved(page);
    assert.equal(await page.getByText(/missing/).count(), 0, 'Nothing is missing any more');

    const before = await stage.records();
    const large = (one: { fields: Record<string, unknown> }): boolean => Number(one.fields[stage.fieldId('Budget')]) > 10000 && Number(one.fields[stage.fieldId('Hours')]) > 200;
    assert(before.some(large) && !before.every(large), 'The data has both kinds');
    await page.getByRole('button', { name: 'Publish and switch on' }).click();
    await page.getByText('On. What you see here is what runs.').waitFor();
    const [first] = before;
    assert(first);
    await ada.send('PATCH', `${projectsApi}/records`, { records: [{ id: first.id, fields: { [stage.fieldId('Title')]: 'Start now' } }] });
    const notesOf = (all: { id: string; fields: Record<string, unknown> }[]) => new Map(all.map((one) => [one.id, one.fields[stage.fieldId('Notes')] ?? null]));
    const expected = new Map(before.map((one) => [one.id, large(one) ? 'Seen by Start now today' : one.fields[stage.fieldId('Notes')] ?? null]));
    await until(async () => (await listed(stage, 'Mark large projects'))?.lastRun?.status, (now) => now === 'succeeded', 'The run is over');
    assert.deepEqual(notesOf(await stage.records()), expected, 'Exactly the large projects were changed');
    await page.getByRole('navigation', { name: 'Automations' }).getByText(/^Worked/).waitFor();

    // A change is only a draft until it is published again, and undo takes it back.
    await notes.click();
    await page.keyboard.press('End');
    await page.keyboard.type(' or so');
    await page.getByText('Your changes below are only a draft').waitFor();
    await page.getByRole('button', { name: /^More about this automation/ }).click();
    await page.getByRole('menuitem', { name: 'Back to the published version' }).click();
    await until(() => notes.innerText(), (now) => !now.includes('or so'), 'The text is the published one again');
    await page.getByRole('button', { name: /^Undo going back/ }).click();
    await until(() => notes.innerText(), (now) => now.includes('or so'), 'Undo brings the change back');

    // One step alone, with a record, and the result stands at the step.
    await step(page, 'Find records').click();
    await page.getByRole('button', { name: 'Test', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('This test changes real data.').waitFor();
    await dialog.getByText('Projects: it changes records').waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Test with real data' }).isDisabled(), true, 'A record has to be chosen first');
    await dialog.getByRole('button', { name: /^Record/ }).click();
    await page.getByRole('combobox', { name: /^Search in/ }).fill('Start now');
    await page.getByRole('option', { name: 'Start now' }).click();
    await dialog.getByRole('button', { name: 'Test with real data' }).click();
    await page.getByText('The test worked.').waitFor();
    await place.getByRole('heading', { name: /^Last test/ }).waitFor();
    await until(stage.records.bind(stage), (all) => all.filter(large).every((one) => one.fields[stage.fieldId('Notes')] === 'Seen by Start now today or so'), 'The test runs the draft');
  },
};
