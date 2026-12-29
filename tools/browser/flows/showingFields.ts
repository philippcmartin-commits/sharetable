import type { Locator, Page } from 'playwright-core';
import { Client } from '../client.ts';
import { PEOPLE } from '../demoData.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { cell, fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { group, isSaved, publish } from './interfaceBuild.ts';

const [ADA] = PEOPLE;
/** "Show Hours only if the budget is above 5000." */
async function onlyIf(place: Locator, name: string): Promise<void> {
  await place.getByRole('button', { name: `Show ${name} only under conditions` }).click();
  const frame = place.getByRole('region', { name: `Show ${name} only if` });
  await frame.getByText('It is always shown.').waitFor();
  await frame.getByText(/protects nothing/).waitFor();
  await frame.getByRole('button', { name: 'Condition' }).click();
  await frame.getByLabel('Field', { exact: true }).selectOption({ label: 'Budget' });
  await frame.getByLabel('Condition', { exact: true }).selectOption({ label: '>' });
  await frame.getByRole('textbox', { name: 'Value' }).fill('5000');
}
const inRecord = (page: Page, name: string): Locator => panel(page).getByRole('region', { name, exact: true });
/** Writes a budget and looks while it is still being written. */
async function follows(page: Page, name: string): Promise<void> {
  const budget = panel(page).getByRole('textbox', { name: 'Budget' });
  await budget.fill('5001');
  await inRecord(page, name).waitFor();
  await budget.fill('500');
  await inRecord(page, name).waitFor({ state: 'detached' });
}

/** The table is shared with the conditions of its view. For somebody without an account the server decides, so the field comes with the answer. */
async function byLink(stage: Stage, recordId: string, { budgetId, hoursId }: { budgetId: string; hoursId: string }): Promise<void> {
  const { ada, baseId, url } = stage.site;
  for (const name of ['viewLinks', 'viewLinksMayChange']) await ada.send('PATCH', '/settings', { [name]: true });
  const { tables } = await ada.send<{ tables: { id: string; views: { id: string; config: unknown }[] }[] }>('GET', `/bases/${baseId}`);
  const [tableId, viewId] = tables.flatMap(({ id, views }) => views.filter(({ config }) => JSON.stringify(config).includes('"showIf"')).map((view) => [id, view.id]))[0] ?? [];
  const asked = { name: 'Conditions', tables: [{ tableId, fieldIds: [stage.fieldId('Title'), budgetId, hoursId], viewId }], mayChange: true, mayCreate: false, mayDelete: false };
  await ada.send('POST', '/session/confirm', { password: ADA.password });
  const { version } = await ada.send<{ version: string }>('POST', `/bases/${baseId}/table-links/preview`, asked);
  const { secret } = await ada.send<{ secret: string }>('POST', `/bases/${baseId}/table-links`, { ...asked, version, expiresAt: null });
  const page = await stage.page();
  const answers: string[] = [];
  page.on('response', (response) => { if (response.url().includes('/api/')) void response.text().then((text) => answers.push(text), () => {}); });
  await page.goto(`${url}/v#${secret}`);
  await cell(page, 1, 0).click();
  await page.keyboard.press('Space');
  const budget = panel(page).getByRole('textbox', { name: 'Budget' });
  await budget.waitFor();
  if (await panel(page).getByText('Hours').count() > 0) throw new Error('A stranger hears of a field that a condition hides');
  await budget.click();
  await budget.fill('7000');
  await budget.press('Enter');
  await inRecord(page, 'Hours').getByRole('textbox').waitFor();
  await until(async () => (await stage.records()).find(({ id }) => id === recordId)?.fields[budgetId], (now) => now === 7000, 'What a stranger wrote is saved');
  if (answers.some((text) => text.includes('showIf'))) throw new Error('A stranger gets the condition');
}
export const showingFields: Flow = {
  name: 'a field is only there while a condition is true, also while somebody writes, and the server decides with a field that the person can\'t see', records: 6,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, benId, url } = site;
    const [first, second] = await stage.records();
    const [budgetId, hoursId] = [stage.fieldId('Budget'), stage.fieldId('Hours')];
    const set = (id: string | undefined, budget: number) => ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id, fields: { [budgetId]: budget, [hoursId]: 12 } }] });
    await set(first?.id, 9000);
    await set(second?.id, 100);

    const page = await stage.signIn('ada', stage.projects);
    await cell(page, 0, 0).waitFor();
    await page.getByRole('toolbar', { name: 'Settings of the view' }).getByRole('button', { name: 'Fields', exact: true }).click();
    const settings = page.getByRole('dialog').last();
    await onlyIf(settings, 'Hours');
    await settings.getByRole('button', { name: 'Hours is only shown under conditions' }).click();
    await page.keyboard.press('Escape');
    await until(async () => JSON.stringify(await ada.send('GET', `/bases/${baseId}`)), (now) => now.includes('"showIf"') && now.includes('5000'), 'The condition is saved in the view');
    await page.goto(`${url}${stage.projects}/${first?.id}`);
    await inRecord(page, 'Hours').waitFor();
    await follows(page, 'Hours');
    // Not only in the fields: nothing in the window says that there is one.
    await panel(page).getByText('Hours').waitFor({ state: 'detached' });

    await byLink(stage, second?.id ?? '', { budgetId, hoursId });

    await ada.send('PUT', `/bases/${baseId}/field-rules`, { principal: { type: 'user', id: benId }, fieldId: budgetId, access: 'hidden' });
    await set(first?.id, 9000);
    const ben = await stage.signIn('ben', `${stage.projects}/${first?.id}`);
    await inRecord(ben, 'Hours').waitFor();
    await set(first?.id, 100);
    await inRecord(ben, 'Hours').waitFor({ state: 'detached' });

    const demo = await addDemoInterface(ada, new Client(url), site);
    const at = `/i/${baseId}/${demo.interfaceId}/${demo.pages.covers}`;
    const builder = await stage.signIn('ada', `${at}?build=1`);
    const fields = await group(builder, 'Fields');
    await fields.getByRole('checkbox', { name: 'Budget', exact: true }).check();
    await fields.getByRole('checkbox', { name: 'Budget can be changed' }).check();
    await onlyIf(fields, 'End');
    await isSaved(builder);
    const said = await publish(builder);
    if (!said.includes('Other conditions decide when End is shown.')) throw new Error(`Publishing doesn't name the condition: ${said}`);
    const reader = await stage.signIn('cem', at, { width: 360, height: 780 });
    await reader.getByRole('button', { name: /^Open/ }).or(reader.locator('[data-record]')).first().click();
    await follows(reader, 'End');
    await fits(reader);
  },
};
