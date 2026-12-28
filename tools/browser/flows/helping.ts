import assert from 'node:assert/strict';
import { fits } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const helping: Flow = {
  name: 'somebody finds the help, searches in it, and reads it on a phone', records: 60,
  async run(stage) {
    const page = await stage.signIn('ben');
    await page.getByRole('button', { name: /Ben/ }).click();
    await page.getByRole('menuitem', { name: 'Help' }).click();
    await page.getByRole('heading', { name: 'Start here', level: 1 }).waitFor();
    const topics = page.getByRole('navigation', { name: 'Help topics' }).getByRole('link');
    const count = await topics.count();
    assert.ok(count > 15);
    await page.getByLabel('Search').last().fill('apostrophe');
    await topics.filter({ hasText: 'Exporting as CSV' }).waitFor();
    assert.ok(await topics.count() < count, 'The search leaves out what does not fit');
    await topics.filter({ hasText: 'Exporting as CSV' }).click();
    await page.getByRole('heading', { name: 'Exporting as CSV', level: 1 }).waitFor();
    assert.match(page.url(), /\/help\/csv-export$/);
    // An address that somebody got wrong, on a small screen.
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`${stage.site.url}/help/nowhere`);
    await page.getByText('There is no help page called “nowhere”').waitFor();
    await fits(page);
    const [search, show] = await Promise.all([page.getByText('Looks in titles').boundingBox(), page.getByRole('button', { name: 'Show sidebar' }).boundingBox()]);
    assert.ok(search && show && search.y > show.y + show.height);
    await page.goto(`${stage.site.url}/help`);
    await topics.filter({ hasText: 'Formulas' }).click();
    const text = page.getByRole('heading', { name: 'Formulas', level: 1 });
    await text.waitFor();
    const at = await text.boundingBox();
    assert.ok(at && at.y > 0 && at.y < 200, 'What was chosen stands at the top');
  },
};
