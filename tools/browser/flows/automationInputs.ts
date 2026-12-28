import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { addStep, newAutomation, saved, settings } from './automation.ts';

export const automationInputs: Flow = {
  name: 'what stands in the settings of an automation is what is saved: half a time, undo, a removed time, and no server', records: 5,
  async run(stage) {
    const page = await stage.signIn('ada', `/${stage.site.baseId}/automations`);
    const place = settings(page);
    const undo = () => page.getByRole('button', { name: /^Undo/ }).click();
    const shows = (label: string, value: string, what: string) => until(() => place.getByLabel(label, { exact: true }).inputValue(), (now) => now === value, what);
    await newAutomation(page, 'Every morning');
    await page.getByRole('button', { name: /^At certain times/ }).click();
    await place.getByLabel('Every how many days', { exact: true }).fill('3');
    await saved(page);
    await undo();
    await shows('Every how many days', '1', 'After an undo the number is the old one again');
    await place.getByLabel('Every how many days', { exact: true }).fill('');
    await place.getByLabel('Time 1', { exact: true }).fill('10:30');
    await shows('Every how many days', '1', 'An empty number shows again what is saved');
    await place.getByRole('button', { name: 'Another time' }).click();
    await shows('Time 2', '11:00', 'The second time is an hour later');
    await place.getByRole('button', { name: 'Remove 10:30' }).click();
    await shows('Time 1', '11:00', 'The time that is left stands there, not the one that was removed');
    const before = await place.getByLabel('Beginning: time', { exact: true }).inputValue();
    await place.getByLabel('Beginning: time', { exact: true }).fill('');
    await place.getByLabel('Time 1', { exact: true }).focus();
    await shows('Beginning: time', before, 'Half a moment shows again what is saved');

    await place.getByRole('button', { name: 'Close the settings' }).click();
    await addStep(page, 'at the beginning', 'Create a record');
    await place.getByLabel('Table', { exact: true }).selectOption({ label: 'Projects' });
    await place.getByRole('button', { name: /^Another field/ }).click();
    await page.getByRole('option', { name: 'Status' }).click();
    await place.getByRole('button', { name: 'Status: none' }).click();
    await page.getByRole('option', { name: 'Done' }).click();
    await saved(page);
    // Two changes of one setting within 1.2 seconds are taken back together.
    await page.waitForTimeout(1300);
    await place.getByRole('button', { name: 'Use a value from the automation for Status' }).click();
    await place.getByRole('button', { name: 'Choose Status from a list instead' }).waitFor();
    await undo();
    await place.getByRole('button', { name: 'Use a value from the automation for Status' }).waitFor();
    await place.getByRole('button', { name: 'Status: Done' }).waitFor();
    await saved(page);

    await page.getByRole('button', { name: 'Publish and switch on' }).click();
    await page.getByText('What you see here is what runs.').waitFor();
    await page.route('**/automations/wfl*', (route) => route.abort());
    await place.getByLabel('Note', { exact: true }).fill('Not on the server');
    await until(() => page.locator('[data-saving]').innerText(), (now) => now === 'Not saved', 'It says that nothing was saved');
    await page.getByText('Your changes below are only a draft').waitFor();
    await page.unroute('**/automations/wfl*');
  },
};
