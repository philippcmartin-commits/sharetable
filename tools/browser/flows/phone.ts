import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

export const phone: Flow = {
  name: 'a record is opened and changed on a phone', records: 60,
  async run(stage) {
    const [first] = await stage.records();
    const page = await stage.signIn('ben', `${stage.projects}/${first?.id}`, { width: 390, height: 780 });
    const title = panel(page).getByRole('region', { name: 'Title' }).getByRole('textbox');
    await title.waitFor();
    await fits(page);
    await title.fill('Changed on the way');
    await title.press('Tab');
    await until(() => stage.records(), (now) => now[0]?.fields[stage.fieldId('Title')] === 'Changed on the way', 'The title was not saved');
    await panel(page).getByRole('button', { name: /^Close/ }).click();
    // Records are cards here, and columns if somebody wants them.
    await page.getByRole('list').getByText('Changed on the way').first().waitFor();
    await fits(page);
    await page.getByRole('button', { name: 'Show as columns' }).click();
    await page.getByRole('gridcell', { name: 'Changed on the way' }).first().waitFor();
    await fits(page);
    await page.getByRole('button', { name: 'Show as cards' }).click();
    await page.getByRole('list').getByText('Changed on the way').first().click();
    await panel(page).getByRole('button', { name: /^Close/ }).click();
    await page.getByRole('button', { name: 'Show sidebar' }).click();
    await page.getByRole('link', { name: 'Clients' }).click();
    await page.getByRole('link', { name: 'Clients' }).waitFor({ state: 'detached' });
    await fits(page);
    const owner = await stage.signIn('ada', '/', { width: 320, height: 640 });
    await nothingCut(stage, owner);
    // The button for the sidebar covers no heading.
    for (const width of [320, 800, 1100]) {
      await owner.setViewportSize({ width, height: 640 });
      for (const path of ['/', '/account', '/admin/users', ...['access', 'trash', 'api', 'snapshots'].map((part) => `/${stage.site.baseId}/${part}`)]) {
        await owner.goto(`${stage.site.url}${path}`);
        const [heading, show] = [owner.locator('h1').first(), owner.getByRole('button', { name: 'Show sidebar' })];
        await heading.waitFor();
        const hide = owner.getByRole('button', { name: 'Hide sidebar' });
        if (await hide.isVisible()) await hide.click();
        await show.waitFor();
        const [text, button] = [await heading.boundingBox(), await show.boundingBox()];
        assert.ok(text && button && (text.y >= button.y + button.height || text.x >= button.x + button.width), `The button for the sidebar covers the heading of ${path} at ${width}`);
      }
    }
  },
};
/** On the smallest phone, in the language with the longest words. */
async function nothingCut(stage: Stage, page: Page): Promise<void> {
  const { url, ada, baseId, workspaceId } = stage.site;
  const { id } = await ada.send<{ id: string }>('POST', `/bases/${baseId}/tables`, { name: 'Veranstaltungsorganisationsübersicht', fields: [{ name: 'Name', type: 'text', options: {} }] });
  await ada.send('DELETE', `/bases/${baseId}/tables/${id}`);
  await ada.send('PUT', '/me/language', { language: 'de' });
  // What is wider than the screen scrolls inside of `main`, so the document alone says nothing.
  const inside = async (): Promise<void> => {
    await fits(page);
    assert.equal(await page.evaluate("(() => { const main = document.getElementById('main'); return main.scrollWidth - main.clientWidth; })()"), 0, `Something is wider than the screen at ${page.url()}`);
  };
  await page.goto(`${url}/${baseId}/trash`);
  await page.getByText('Veranstaltungsorganisationsübersicht').waitFor();
  await inside();
  await page.goto(`${url}/${baseId}/access`);
  await page.getByRole('button', { name: 'Rolle geben' }).waitFor();
  await inside();
  await page.goto(`${url}/extensions/${workspaceId}`);
  const heading = await page.getByRole('heading', { name: 'Erweiterungen von' }).boundingBox();
  assert.ok(heading && heading.width > 250, 'The heading has the whole width');
  await ada.send('PUT', '/me/language', { language: 'en' });
  await page.reload();
  // Somebody with news, so that there are two buttons beside the heading.
  const reader = await stage.signIn('ben', '/account', { width: 320, height: 640 });
  await reader.locator('select:has(option[lang=de])').selectOption('de');
  await reader.locator('html[lang=de]').waitFor();
  await reader.getByRole('button', { name: /^Benachrichtigungen/ }).click();
  await reader.getByRole('button', { name: 'Alle als gelesen markieren' }).waitFor();
  for (const name of ['Alle als gelesen markieren', 'Worüber du benachrichtigt wirst']) {
    const button = await reader.getByRole('button', { name }).boundingBox();
    assert.ok(button && button.x >= 0 && button.x + button.width <= 320, `“${name}” is on the screen`);
  }
}
