import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import type { BrowserContext } from 'playwright-core';
import type { Flow } from '../stage.ts';

const BLOCK = 2;
const ALLOW = 1;
/** A real profile with the setting that people choose. Taking storage away inside the page would only be a guess at what the browser does. */
export async function visit(url: string, isAllowed: boolean, look: (context: BrowserContext, errors: string[]) => Promise<void>): Promise<void> {
  const profile = mkdtempSync(join(tmpdir(), 'toastable-flows-cookies-'));
  mkdirSync(join(profile, 'Default'));
  const cookies = isAllowed ? { [`${url},*`]: { setting: ALLOW } } : {};
  writeFileSync(join(profile, 'Default/Preferences'), JSON.stringify({ profile: { default_content_setting_values: { cookies: BLOCK }, content_settings: { exceptions: { cookies } } } }));
  const open = (channel: string): Promise<BrowserContext> => chromium.launchPersistentContext(profile, { channel, locale: 'en-GB' });
  const context = await open('chrome').catch(() => open('msedge'));
  try {
    const errors: string[] = [];
    context.on('weberror', (error) => { errors.push(error.error().message); });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
    await look(context, errors);
    assert.deepEqual(errors, []);
  } finally { await context.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
}

export const cookiesBlocked: Flow = {
  name: 'a browser that blocks cookies says so instead of staying white, and an allowed address is enough', records: 0,
  async run({ site }) {
    const address = `${site.url}/setup?for=always#${site.setupCode}`;
    await visit(site.url, false, async (context) => {
      const page = await context.newPage();
      await page.goto(address);
      await page.getByRole('heading', { name: 'Your browser blocks cookies' }).waitFor();
      assert.equal(await page.getByLabel('Address to allow').inputValue(), site.url);
      await page.getByRole('button', { name: 'Copy the address' }).click();
      await page.getByText('The address is copied.').waitFor();
      assert.equal(await page.evaluate('navigator.clipboard.readText()'), site.url);
      await page.getByRole('button', { name: 'Copy the link to this page' }).click();
      await page.getByText('The link is copied.').waitFor();
      assert.equal(await page.evaluate('navigator.clipboard.readText()'), address);
    });
    await visit(site.url, true, async (context) => {
      const page = await context.newPage();
      await page.goto(address);
      await page.getByRole('heading', { name: 'Set up Toastable' }).waitFor();
      await page.getByLabel('Your name').fill('Cleo Marsh');
      await page.getByLabel('Email').fill('cleo@example.com');
      for (const field of await page.locator('input[type=password]').all()) await field.fill('nine slow trains at dusk');
      await page.getByRole('checkbox', { name: 'Tell me when there is a newer version' }).uncheck();
      await page.getByRole('button', { name: 'Create account' }).click();
      await page.getByRole('heading', { name: 'First steps' }).waitFor();
      await page.reload();
      await page.getByRole('heading', { name: 'First steps' }).waitFor();
    });
  },
};
