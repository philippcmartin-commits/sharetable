import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { listed, saved, settings, step } from './automation.ts';

interface Draft { steps: { type: string; tableId?: string; limit?: number; description?: string }[] }
const inFocus = (page: Page): Promise<string> => page.evaluate('document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || ""');
/** Goes on with Tab until this has the focus, as somebody without a mouse does. */
async function tabTo(page: Page, name: RegExp, key = 'Tab'): Promise<void> {
  const seen: string[] = [];
  for (let presses = 0; presses < 60; presses += 1) {
    const now = await inFocus(page);
    if (name.test(now)) return;
    seen.push(now.slice(0, 30));
    await page.keyboard.press(key);
  }
  throw new Error(`Tab never came to ${String(name)}, only to ${seen.join(' | ')}`);
}
export const automationEdits: Flow = {
  name: 'a step with only the keyboard, two people in one draft, a field that is deleted, and an automation that comes back', records: 5,
  async run(stage) {
    const { site: { ada, baseId, tables: { projects, clients } } } = stage;
    const notes = stage.fieldId('Notes');
    const made = await ada.send<{ id: string; revision: number }>('POST', `/bases/${baseId}/automations`, { name: 'Tidy up', draft: {
      trigger: { type: 'recordCreated', tableId: projects.id },
      steps: [{ id: 'stpUpdate00000000', type: 'updateRecord', description: 'Write a note', tableId: projects.id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [notes]: { k: 'value', value: 'New' } } }],
    } });
    const path = `/bases/${baseId}/automations/${made.id}`;
    const draft = async (): Promise<Draft> => (await ada.send<{ draft: Draft }>('GET', path)).draft;
    const kinds = async (): Promise<string> => (await draft()).steps.map(({ type }) => type).join();
    const page = await stage.signIn('ada', `/${baseId}/automations/${made.id}`);
    await step(page, 'Write a note').waitFor();

    // Only the keyboard: add a step, choose its table and how many, move it up, delete it, and take that back.
    await tabTo(page, /^Add a step at the beginning/);
    await page.keyboard.press('Enter');
    await until(() => inFocus(page), (now) => now.includes('Find records'), 'The menu has the focus');
    await page.keyboard.press('Enter');
    await settings(page).getByRole('heading', { name: 'Find records' }).waitFor();
    await tabTo(page, /^Table$/);
    await page.keyboard.type('Clients');
    await until(async () => (await draft()).steps[0]?.tableId, (now) => now === clients.id, 'The table is saved');
    await page.keyboard.press('Escape');
    await until(() => inFocus(page), (now) => now.startsWith('1 Find records'), 'Escape goes back to the card');
    await page.keyboard.press('Alt+ArrowDown');
    await until(kinds, (now) => now === 'updateRecord,findRecords', 'Alt and arrow down move the step');
    await until(() => inFocus(page), (now) => now.startsWith('2 Find records'), 'The focus stays on it');
    await page.keyboard.press('Delete');
    await until(kinds, (now) => now === 'updateRecord', 'Delete removes the step');
    await page.keyboard.press('ControlOrMeta+z');
    await until(kinds, (now) => now === 'updateRecord,findRecords', 'Control and Z bring it back');

    // Somebody else is faster. Nothing is overwritten until it is clear what counts.
    await saved(page);
    const other = await stage.signIn('ada', `/${baseId}/automations/${made.id}`);
    await step(other, 'Write a note').click();
    await step(page, 'Write a note').click();
    await other.route('**/automations/wfl*', async (route) => { if (route.request().method() === 'GET') await route.abort(); else await route.continue(); });
    await settings(page).getByLabel('Note', { exact: true }).fill('From the first');
    await until(async () => (await draft()).steps[0]?.description, (now) => now === 'From the first', 'The first one is saved');
    // It hears nothing until something is typed: with the news in time there would be no conflict.
    await settings(other).getByLabel('Note', { exact: true }).fill('From the second');
    await other.unroute('**/automations/wfl*');
    await other.getByText('has changed this automation in the meantime').waitFor();
    assert.equal((await draft()).steps[0]?.description, 'From the first', 'The second one overwrites nothing');
    assert.equal(await other.locator('[data-saving]').innerText(), 'Not saved');
    await other.getByRole('button', { name: 'Keep mine' }).click();
    await until(async () => (await draft()).steps[0]?.description, (now) => now === 'From the second', 'Now it is the second one');
    await until(() => settings(page).getByLabel('Note', { exact: true }).inputValue(), (now) => now === 'From the second', 'The first window shows it by itself');
    await other.close();

    // A field that an automation uses is deleted: the running one says so in the list, and the step says where.
    await step(page, 'Find records').click();
    await page.keyboard.press('Delete');
    await saved(page);
    await page.getByRole('button', { name: 'Publish and switch on' }).click();
    await page.getByText('On. What you see here is what runs.').waitFor();
    await ada.send('DELETE', `/bases/${baseId}/tables/${projects.id}/fields/${notes}`);
    await page.getByRole('navigation', { name: 'Automations' }).getByText('Something it uses is missing').waitFor();
    await step(page, 'From the second').click();
    await settings(page).getByText('This step fills in a field that was deleted.').waitFor();
    await settings(page).getByRole('button', { name: 'Remove the deleted field' }).click();
    await until(async () => JSON.stringify((await draft()).steps[0]), (now) => !now.includes(notes), 'The deleted field is out of the step');

    await page.getByRole('button', { name: 'More about Tidy up' }).click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('heading', { name: 'No automations yet' }).waitFor();
    assert.equal(await listed(stage, 'Tidy up'), undefined);
    await page.getByRole('region', { name: 'Messages' }).locator('div').filter({ hasText: 'is in the trash' }).getByRole('button', { name: 'Undo' }).click();
    await until(async () => (await listed(stage, 'Tidy up'))?.state, (now) => now === 'off', 'It is back, and switched off');
    await page.getByRole('link', { name: /^Tidy up/ }).waitFor();
  },
};
