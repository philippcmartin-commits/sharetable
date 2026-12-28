import { fits, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { addStep, listed, newAutomation, saved, settings, step } from './automation.ts';

export const automationPhone: Flow = {
  name: 'on a phone an automation for certain times is built, and the settings cover the screen', records: 5,
  async run(stage) {
    const page = await stage.signIn('ada', `/${stage.site.baseId}/automations`, { width: 390, height: 844 });
    await newAutomation(page, 'Every morning');
    await fits(page);
    await page.getByRole('button', { name: /^At certain times/ }).click();
    await settings(page).getByRole('heading', { name: 'Next times' }).waitFor();
    await until(() => settings(page).getByRole('region', { name: 'Next times' }).getByRole('listitem').count(), (now) => now === 5, 'Five times are shown');
    await fits(page);
    const box = await settings(page).boundingBox();
    await until(() => Promise.resolve(box?.width), (now) => now === 390, 'The settings are as wide as the screen');
    await settings(page).getByRole('button', { name: 'Close the settings' }).click();
    await addStep(page, 'at the beginning', 'Create a record');
    await settings(page).getByLabel('Table', { exact: true }).selectOption({ label: 'Clients' });
    await settings(page).getByRole('button', { name: /^Another field/ }).click();
    await page.getByRole('option', { name: 'Name' }).click();
    await settings(page).getByRole('textbox', { name: 'Name', exact: true }).fill('Every day a new one');
    await fits(page);
    await settings(page).getByRole('button', { name: 'Close the settings' }).click();
    await saved(page);
    await page.getByRole('button', { name: 'Publish and switch on' }).click();
    await until(async () => (await listed(stage, 'Every morning'))?.state, (now) => now === 'on', 'It is switched on');
    await step(page, 'Create a record').waitFor();
    await fits(page);
    await page.getByRole('link', { name: 'All automations' }).click();
    await page.getByRole('switch', { name: 'Every morning is on' }).click();
    await until(async () => (await listed(stage, 'Every morning'))?.state, (now) => now === 'off', 'The switch in the list works');
    await fits(page);
  },
};
