import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import type { Flow } from '../stage.ts';

const lang = (page: Page): Promise<string | null> => page.locator('html').getAttribute('lang');

export const languages: Flow = {
  name: 'the app follows the browser, somebody chooses another language before signing in, and Ada takes hers along to every device', records: 3,
  async run(stage) {
    const trash = `/${stage.site.baseId}/trash`;
    const french = await stage.page(undefined, { locale: 'fr-CA' });
    await french.goto(stage.site.url);
    await french.getByRole('button', { name: 'Français', pressed: true }).waitFor();
    assert.equal(await lang(french), 'fr');
    await french.getByRole('button', { name: 'Deutsch' }).click();
    await french.locator('html[lang=de]').waitFor();
    await french.reload();
    await french.getByRole('button', { name: 'Deutsch', pressed: true }).waitFor();

    // A language that the app doesn't have.
    const dutch = await stage.page(undefined, { locale: 'nl-NL' });
    await dutch.goto(stage.site.url);
    await dutch.getByRole('button', { name: 'English', pressed: true }).waitFor();

    const ada = await stage.signIn('ada', '/account');
    await ada.locator('select:has(option[lang=de])').selectOption('de');
    await ada.locator('html[lang=de]').waitFor();
    assert.equal(await ada.locator('select:has(option[lang=de])').inputValue(), 'de');
    await ada.goto(stage.site.url + trash);
    await ada.getByText('Der Papierkorb ist leer').waitFor();

    // Another device: English until she signs in.
    const other = await stage.page();
    await other.goto(stage.site.url + trash);
    assert.equal(await lang(other), 'en');
    await other.locator('input[type=email]').fill(PEOPLE[0].email);
    await other.locator('input[type=password]').fill(PEOPLE[0].password);
    await other.locator('button[type=submit]').click();
    await other.getByText('Der Papierkorb ist leer').waitFor();
    assert.equal(await lang(other), 'de');

    // Back to the browser, which is English here.
    await other.goto(`${stage.site.url}/account`);
    await other.locator('select:has(option[lang=de])').selectOption('browser');
    await other.locator('html[lang=en]').waitFor();
    assert.equal(await other.locator('select:has(option[lang=de])').inputValue(), 'browser');
  },
};
