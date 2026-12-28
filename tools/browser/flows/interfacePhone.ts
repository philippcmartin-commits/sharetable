import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { fits, panel, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const interfacePhone: Flow = {
  name: 'an interface on a phone: pages behind a button, records as cards, a dashboard in one column', records: 40,
  async run(stage) {
    const { site } = stage;
    const { interfaceId } = await addDemoInterface(site.ada, new Client(site.url), site);
    const page = await stage.signIn('cem', `/i/${site.baseId}/${interfaceId}`, { width: 360, height: 740 });
    const open = async (name: string): Promise<void> => {
      await page.getByRole('button', { name: 'Show sidebar' }).click();
      await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true }).click();
      await page.getByRole('navigation', { name: 'Pages' }).waitFor({ state: 'detached' });
    };
    await page.getByRole('heading', { name: 'Good to have you here' }).waitFor();
    await fits(page);
    await open('Projects');
    const first = page.getByRole('list').getByRole('article').first();
    await first.waitFor();
    await fits(page);
    await first.click();
    await panel(page).getByRole('checkbox').first().waitFor();
    await fits(page);
    const status = page.getByRole('region', { name: 'Title' }).getByRole('textbox');
    await status.fill('Aardvark on the way');
    await status.press('Tab');
    await until(() => stage.records(), (all) => all.some(({ fields }) => fields[stage.fieldId('Title')] === 'Aardvark on the way'), 'The title was not saved');
    await panel(page).getByRole('button', { name: /^Close/ }).click();
    // A new one, and away with it again. It asks, because nobody can bring something back through a page.
    await page.getByRole('button', { name: 'New record' }).click();
    const title = panel(page).getByRole('region', { name: 'Title' }).getByRole('textbox');
    await title.fill('Only for a moment');
    await title.press('Tab');
    const isThere = async (): Promise<boolean> => (await stage.site.ada.send<{ records: unknown[] }>('POST', `${stage.projectsApi}/records/query`, { search: 'Only for a moment' })).records.length > 0;
    await until(isThere, (now) => now, 'The new record was not saved');
    await panel(page).getByRole('button', { name: /^Close/ }).click();
    await page.getByRole('searchbox').fill('Only for a moment');
    await page.getByRole('article').filter({ hasText: 'Only for a moment' }).getByRole('button', { name: /^More/ }).click();
    await page.getByRole('menuitem', { name: /^Delete/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Delete/ }).click();
    await until(isThere, (now) => !now, 'The record is deleted');
    await open('Numbers');
    const places = await until(async () => Promise.all((await page.getByRole('main').getByRole('region').all()).map((item) => item.boundingBox())), (all) => all.length >= 6, 'All parts of the dashboard');
    if (new Set(places.map((place) => place?.x)).size !== 1) throw new Error('The parts of the dashboard don\'t stand below each other');
    await fits(page);
    for (const name of ['By status', 'Plan', 'Covers', 'Project', 'New project']) { await open(name); await page.waitForTimeout(400); await fits(page); }
  },
};
