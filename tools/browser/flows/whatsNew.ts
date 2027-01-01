import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Page } from 'playwright-core';
import { toSign } from '../../../packages/server/src/updates/signed.ts';
import { signedRelease } from '../../build/signRelease.ts';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { strangersOf } from './moving.ts';

const PROJECT = 'https://github.com/invented/table';
const DOT = 'There is something new in Toastable';
/** After the accounts of the demo were made, so that this version is an update for them. */
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const CHANGES = `# Top\n\n## Not released yet\n\n### New\n\n- A secret plan\n\n## 0.2.0 (${tomorrow})\n\n### New\n\n- Extensions of your own. (step 12)\n\n### Security\n\n- A hole is closed.\n\n## 0.1.0 (2026-12-26)\n\n### New\n\n- Tables and forms.\n`;
const NOTES = `### Security\n\n- Another hole. <img src=x onerror=alert(1)> [Read more](${PROJECT}/pull/7) [Click here](https://evil.example/)\n`;
const asked: string[] = [];
let isGone = false;
/** Says that it will do it, and never stops the server of this walk. */
const wanted: string[] = [];
const pair = generateKeyPairSync('ed25519');
const PACK = Buffer.from('a whole program');
const SIGNED = signedRelease('0.2.1', [{ system: 'win32-x64', content: PACK }], (content) => sign(null, toSign(content), pair.privateKey).toString('base64url'));
const PLACE = '/invented/table/releases/download/v0.2.1/';
let refuse: (version: string, said: string) => void = () => {};
let hasPack = false;

export const whatsNew: Flow = {
  name: 'after an update a dot leads to what is new, an admin looks for a newer version, and whoever has only an interface hears nothing of all that', records: 10, sourceOnly: true,
  async beside() {
    const folder = mkdtempSync(join(tmpdir(), 'toastable-news-'));
    const changelog = join(folder, 'CHANGELOG.md');
    writeFileSync(changelog, CHANGES);
    // Stands in for GitHub, which is never asked by a test.
    const github = createServer((request, response) => {
      asked.push(request.url ?? '');
      if (isGone) { response.destroy(); return; }
      if (request.url?.startsWith(PLACE)) { response.statusCode = hasPack ? 200 : 404; response.end(request.url.endsWith('.pack') ? PACK : SIGNED); return; }
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify([{ tag_name: 'v0.2.1', draft: false, prerelease: false, published_at: '2027-02-01T10:00:00Z', body: NOTES }, { tag_name: 'v0.2.0', draft: false, prerelease: false, body: '' }]));
    });
    await new Promise<void>((resolve) => { github.listen(0, '127.0.0.1', resolve); });
    const { port } = github.address() as AddressInfo;
    const addresses = { api: `http://127.0.0.1:${port}`, files: `http://127.0.0.1:${port}`, web: { hosts: [`127.0.0.1:${port}`], allowed: [{ host: '127.0.0.1', port }] } };
    const installer = { folder: join(folder, 'download'), failed: null, ask: (version: string) => { wanted.push(version); return true; }, whenRefused: (tell: typeof refuse) => { refuse = tell; } };
    const manifest = { version: '0.2.0', repository: 'github:invented/table', updateKeys: [pair.publicKey.export({ format: 'jwk' })['x']] };
    return {
      options: { updates: { changelog, isBuilt: true, manifest, addresses, installer, system: 'win32-x64' } },
      stop: async () => { github.closeAllConnections(); await new Promise((resolve) => { github.close(resolve); }); rmSync(folder, { recursive: true, force: true }); },
    };
  },
  async run(stage) {
    const { site } = stage;
    await addDemoInterface(site.ada, new Client(site.url), site);
    const page = await stage.signIn('ada');
    const foreign = strangersOf(stage, page);
    await theDot(page);
    await newerVersions(stage, page);
    await others(stage);
    assert.deepEqual(foreign, [], 'The browser asks nobody but our own server');
  },
};
const versions = (page: Page) => page.getByRole('main').getByRole('region', { name: /^(Version|Not released)/ });

async function theDot(page: Page): Promise<void> {
  const [person, dot] = [page.getByRole('button', { name: /Ada/ }), page.getByRole('img', { name: DOT })];
  await dot.waitFor();
  await person.click();
  await page.getByRole('menuitem', { name: 'What’s new not seen yet' }).click();
  await page.getByRole('heading', { name: 'What’s new', level: 1 }).waitFor();
  await versions(page).first().waitFor();
  assert.deepEqual(await versions(page).getByRole('heading', { level: 2 }).allInnerTexts(), ['Version 0.2.0', 'Version 0.1.0'], 'What isn’t released is nothing for an installed program');
  assert.match(await versions(page).first().innerText(), /Installed[^]*Extensions of your own\. \(step 12 of the database\)[^]*A hole is closed/);
  assert.doesNotMatch(await versions(page).last().innerText(), /Installed/);
  assert.equal(await dot.count(), 0);
  await page.reload();
  await versions(page).first().waitFor();
  assert.equal(await dot.count(), 0, 'Seen once is enough');
  await person.click();
  await page.getByRole('menuitem', { name: 'What’s new', exact: true }).waitFor();
  await page.keyboard.press('Escape');
}

async function newerVersions(stage: Stage, page: Page): Promise<void> {
  const section = page.getByRole('region', { name: 'Newer versions' });
  await page.goto(`${stage.site.url}/admin/server`);
  await section.getByText('Off. Nobody is told').waitFor();
  assert.deepEqual(asked, [], 'Nobody is asked before somebody switched it on');
  await section.getByRole('button', { name: 'Look for newer versions' }).click();
  await section.getByText('There is a newer version. Version 0.2.0 runs here.').waitFor();
  assert.deepEqual(asked, ['/repos/invented/table/releases?per_page=20']);
  const newer = section.getByRole('article', { name: 'Version 0.2.1' });
  assert.match(await newer.innerText(), /1 February 2027[^]*Repairs a security hole[^]*Only repairs/);
  await newer.getByText('What it brings').click();
  await newer.getByText('<img src=x onerror=alert(1)>').waitFor();
  assert.deepEqual(await Promise.all((await newer.getByRole('link').all()).map((link) => link.getAttribute('href'))), [`${PROJECT}/pull/7`, `${PROJECT}/releases/tag/v0.2.1`], 'Links lead to the project alone');
  assert.equal(await newer.locator('img').count(), 0);
  await install(page, section);
  // Nobody answers any more: no window, no lost knowledge.
  isGone = true;
  await section.getByRole('button', { name: 'Look now' }).click();
  await section.getByText('Since then nobody answered.').waitFor();
  assert.equal(await newer.count(), 1);
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page);
  await page.goto(`${stage.site.url}/whats-new`);
  await page.getByText('Version 0.2.1 is out.').waitFor();
  await fits(page);
  await page.getByRole('link', { name: 'See what it brings' }).click();
  await section.getByRole('button', { name: 'Stop looking' }).click();
  await section.getByText('Off. Nobody is told').waitFor();
  assert.equal(await newer.count(), 0);
}

/** What the page says on the way. That it really happens is tried with the real programs (`tools/build/selfUpdateTrial.ts`). */
async function install(page: Page, section: Locator): Promise<void> {
  const button = section.getByRole('button', { name: 'Update to version 0.2.1' });
  const press = async (): Promise<void> => {
    await button.click();
    const sure = page.getByRole('dialog', { name: 'Update to version 0.2.1?' });
    await sure.getByText('nobody can work in that time').waitFor();
    await sure.getByRole('button', { name: 'Update', exact: true }).click();
  };
  await press();
  await section.getByText('Version 0.2.1 was not installed. It could not be downloaded.').waitFor();
  await section.getByText('The version from before goes on, with all data.').waitFor();
  assert.deepEqual(wanted, []);
  hasPack = true;
  await press();
  await section.getByText('Version 0.2.1 is being installed.').waitFor();
  await section.getByRole('progressbar', { name: 'Installing version 0.2.1' }).waitFor();
  assert.deepEqual([wanted, await button.count()], [['0.2.1'], 0]);
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  refuse('0.2.1', 'made to fail');
  await section.getByText('The new version didn’t run here.').waitFor();
  await section.getByText('Details').click();
  await section.getByText('made to fail').waitFor();
  await button.waitFor();
}

async function others(stage: Stage): Promise<void> {
  const ben = await stage.signIn('ben', '/help');
  await ben.getByRole('img', { name: DOT }).waitFor();
  await ben.getByRole('link', { name: 'What’s new in Toastable' }).click();
  await versions(ben).first().waitFor();
  const text = await ben.getByRole('main').innerText();
  assert.match(text, /Extensions of your own\./);
  assert.doesNotMatch(text, /step 12|is out/, 'Only who runs the server is told of steps and newer versions');
  await until(() => ben.getByRole('img', { name: DOT }).count(), (count) => count === 0, 'The dot goes once the page was open');

  const cem = await stage.signIn('cem', '/whats-new');
  await cem.getByRole('heading', { name: 'Good to have you here' }).waitFor();
  await cem.getByRole('button', { name: /Cem/ }).click();
  await cem.getByRole('menuitem', { name: 'Help' }).waitFor();
  assert.equal(await cem.getByRole('menuitem', { name: /new/ }).count(), 0);
  assert.equal(await cem.getByRole('img', { name: DOT }).count(), 0);
  await cem.getByRole('menuitem', { name: 'Help' }).click();
  await cem.getByRole('heading', { name: 'Start here', level: 1 }).waitFor();
  assert.equal(await cem.getByRole('link', { name: /What’s new/ }).count(), 0);
}
