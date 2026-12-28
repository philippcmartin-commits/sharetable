import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { writeJoinLink } from '../../../packages/shared/src/api/joinLink.ts';
import { buildProgram, thisSystem } from '../../build/program.ts';
import { root } from '../../files.ts';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { freePort } from '../launch.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const NODE = process.platform === 'win32' ? 'node.exe' : 'node';
const TO = 'reports@example.org';
const BUTTON = 'Send an error report';
/** The name of a table that gets into an error. */
const SECRET = 'Salaries';
const NOT_LOADED = 'This page could not be loaded. Load it again.';

/** Runs inside the page. No test may ever open a mail program, so a click on such a link is only written down. */
const CATCH_MAILS = `globalThis.caughtMails = [];
addEventListener('click', (event) => {
  const link = event.target.closest('a[href^="mailto:" i]');
  if (link) { event.preventDefault(); caughtMails.push(link.getAttribute('href')); }
}, { capture: true });`;
/** Before anything else happens in the page. */
const guarded = async (page: Page): Promise<Page> => { await page.context().addInitScript(CATCH_MAILS); await page.goto('about:blank'); return page; };
async function mailAfter(page: Page, click: () => Promise<void>): Promise<string> {
  assert.equal(await page.evaluate('Array.isArray(caughtMails)'), true, 'Mails are caught');
  await click();
  return decodeURIComponent(await page.evaluate<string>('caughtMails.splice(0).join(" and ")')).replaceAll('\r\n', '\n');
}
const copied = (page: Page): Promise<string> => page.evaluate<string>('navigator.clipboard.readText()').then((text) => text.replaceAll('\r\n', '\n'));
/** React writes a fault that was caught into the console. Those were made on purpose. */
const expected = ({ problems }: Stage): void => { assert(problems.length > 0); problems.length = 0; };

/** An answer in which one part is something else than a text everywhere. React says the words in it when it fails. */
const harmed = (text: string, part: string): string => JSON.stringify(JSON.parse(text, (key, value: unknown) => (key === part ? { [SECRET]: 1 } : value)));
const harm = (page: Page, address: RegExp, part: string): Promise<unknown> => page.route(address, async (route) => {
  const answer = await route.fetch();
  await route.fulfill({ response: answer, body: harmed(await answer.text(), part) });
});

async function inTheApp(stage: Stage): Promise<void> {
  const { site } = stage;
  const page = await guarded(await stage.signIn('ada'));
  await harm(page, /\/api\/v1\/users$/, 'email');
  await page.goto(`${site.url}/admin/users`);
  await page.getByText('This screen has a fault.').waitFor();
  assert(stage.problems.some((problem) => problem.includes(SECRET)), 'The error itself has the secret in it');
  expected(stage);
  await page.getByRole('button', { name: BUTTON }).click();
  const dialog = page.getByRole('dialog', { name: BUTTON });
  const report = dialog.getByRole('region', { name: 'The whole report' }).locator('pre');
  await dialog.getByText('ShareTable itself sends nothing').waitFor();
  const text = await report.innerText();
  assert.match(text, /^ShareTable 0\.3\.0\nSystem: (Windows|Mac|Linux)[^]*\nBrowser: (Chrome|Edge) \d+\nWhere: admin, users\nTime: [^]*\nWhat happened:\nError: Minified React error [^]* \(error #31\)\n {2}at files\/[A-Za-z]+-[\w-]{8}\.js:\d+:\d+/);
  for (const one of [SECRET, new URL(site.url).host, 'ada@example.com']) assert(!text.toLowerCase().includes(one.toLowerCase()), `${one} is in the report`);
  await dialog.getByLabel('What were you doing?').fill('I opened the users.');
  await until(() => report.innerText(), (now) => now.includes('What I say about it:\nI opened the users.'), 'The line is in the report');
  const whole = await report.innerText();
  assert.equal(await mailAfter(page, () => dialog.getByRole('link', { name: 'Open my mail program' }).click()), `mailto:${TO}?subject=ShareTable: error report&body=${whole}`);
  await dialog.getByRole('button', { name: 'Copy the report' }).click();
  await dialog.getByRole('status').getByText('The report is copied.').waitFor();
  assert.equal(await copied(page), whole);

  // Too long for a mail program: it is copied, and the mail says so.
  await dialog.getByLabel('What were you doing?').fill('ä'.repeat(900));
  await until(() => report.innerText(), (now) => now.includes('äää'), 'The long line is in the report');
  assert.equal(await mailAfter(page, () => dialog.getByRole('link', { name: 'Open my mail program' }).click()), `mailto:${TO}?subject=ShareTable: error report&body=Paste the report here. It is copied already.`);
  await dialog.getByRole('status').getByText('Paste it into the mail').waitFor();
  assert((await copied(page)).includes('ä'.repeat(900)));
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page);
}

async function fromTheMenu(stage: Stage): Promise<void> {
  const page = await guarded(await stage.signIn('ben'));
  const open = async (path: string): Promise<void> => { await page.goto(`${stage.site.url}${path}`); await page.getByRole('button', { name: /Ben/ }).click(); await page.getByRole('menuitem', { name: 'Help' }).waitFor(); };
  await open('/help');
  await page.getByRole('menuitem', { name: 'Report a problem' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report a problem' });
  await dialog.getByLabel('What is wrong?').fill('The search finds nothing.');
  const text = await until(() => dialog.locator('pre').innerText(), (now) => now.includes('The search finds nothing.'), 'The line is in the report');
  assert.match(text, /Where: help\n/);
  assert(!text.includes('What happened'));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });

  await stage.site.ada.send('PATCH', '/settings', { errorReports: false });
  await open('/help');
  assert.equal(await page.getByRole('menuitem', { name: 'Report a problem' }).count(), 0, 'An admin can switch it off');
  await stage.site.ada.send('PATCH', '/settings', { errorReports: true });
}

async function whenNothingLoads(stage: Stage): Promise<void> {
  const page = await guarded(await stage.signIn('ben'));
  await page.route(/\/files\/App-[\w-]+\.js/, (route) => route.abort());
  await page.goto(stage.site.url);
  await page.getByRole('alert').getByText(NOT_LOADED).waitFor();
  await page.getByText(BUTTON).click();
  const report = await page.getByLabel('The whole report').inputValue();
  assert.match(report, /Where: before the first screen\n[^]*What happened:\nTypeError: Failed to fetch dynamically imported module: files\/App-/);
  assert(!report.includes(new URL(stage.site.url).host));
  assert((await mailAfter(page, () => page.getByRole('link', { name: 'Open my mail program' }).click())).startsWith(`mailto:${TO}?`));
  await page.getByRole('button', { name: 'Copy the report' }).click();
  await page.getByText('The report is copied.').waitFor();
  assert.equal(await copied(page), report);
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page);
}

/** Whoever has only an interface sees that something is wrong, and is offered nothing. */
async function forGuests(stage: Stage): Promise<void> {
  const page = await guarded(await stage.signIn('cem'));
  await page.goto(stage.site.url);
  await page.getByRole('button', { name: /Cem/ }).click();
  await page.getByRole('menuitem', { name: 'Help' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'Report a problem' }).count(), 0);
  await harm(page, /\/api\/v1\/.*(interfaces|bases)/, 'name');
  await page.goto(stage.site.url);
  await page.getByText('This screen has a fault.').waitFor();
  expected(stage);
  assert.equal(await page.getByText(BUTTON).count(), 0);
  await page.route(/\/files\/App-[\w-]+\.js/, (route) => route.abort());
  const asked = page.waitForResponse(/\/api\/v1\/session$/);
  await page.goto(stage.site.url);
  await (await asked).finished();
  await page.getByText(NOT_LOADED).waitFor();
  assert.equal(await page.getByText(BUTTON).count(), 0);
}

async function inTheSetup(stage: Stage): Promise<void> {
  const here = mkdtempSync(join(tmpdir(), 'sharetable-report-'));
  const [program, folder] = [join(here, 'program'), join(here, 'try')];
  const { bugs: { email } } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { bugs: { email: string } };
  await buildProgram(program, [thisSystem()], undefined, stage.app);
  try { linkSync(process.execPath, join(program, NODE)); } catch { copyFileSync(process.execPath, join(program, NODE)); }
  const child = spawn(join(program, NODE), [join(program, 'manage.js'), 'guide', '--rehearse', folder, '--port', String(await freePort())], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
  const ended = once(child, 'exit');
  try {
    const page = await guarded(await stage.page({ width: 860, height: 780 }));
    const address = join(folder, 'address.txt');
    await until(() => Promise.resolve(existsSync(address)), Boolean, 'The setup shows its window');
    await page.goto(readFileSync(address, 'utf8').trim());
    await page.getByRole('link', { name: 'Connect to one that exists' }).click();
    const nobody = `127.0.0.1:${await freePort()}`;
    await page.getByLabel('The link').fill(writeJoinLink({ origin: `https://${nobody}`, fingerprint: 'ab'.repeat(32), invite: 'an-invite-of-somebody', others: [] }));
    await page.getByRole('button', { name: 'Go on' }).click();
    await page.getByRole('heading', { name: 'What you can do' }).waitFor();
    await page.getByRole('link', { name: BUTTON }).click();
    await page.getByRole('heading', { level: 1, name: BUTTON }).waitFor();
    await page.getByLabel('What were you doing?').fill('I pasted a link.');
    await page.getByRole('button', { name: 'Put it into the report' }).click();
    const report = page.getByLabel('The whole report');
    await until(() => report.inputValue(), (now) => now.includes('What I say about it:\nI pasted a link.'), 'The line is in the report');
    const text = await report.inputValue();
    assert.match(text, /^ShareTable \d[^]*\nSystem: (Windows|Mac|Linux) [^]*\nBrowser: (Chrome|Edge) \d+\nWhere: setup, [A-Za-z ]+\n[^]*What happened:\nError notFound/);
    for (const one of [nobody, '127.0.0.1', 'an-invite', 'abab', tmpdir(), 'sharetable-report-']) assert(!text.toLowerCase().includes(one.toLowerCase()), `${one} is in the report`);
    const mail = await mailAfter(page, () => page.getByRole('link', { name: 'Open my mail program' }).click());
    assert(mail.startsWith(`mailto:${email}?subject=ShareTable: error report&body=`), mail);
    await page.getByRole('button', { name: 'Copy the report' }).click();
    await page.getByRole('button', { name: 'Copied' }).waitFor();
    await page.setViewportSize({ width: 320, height: 640 });
    await fits(page);
  } finally {
    child.kill();
    await ended;
    rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
}

export const errorReport: Flow = {
  name: 'whoever meets a fault sees a whole report and sends it with their own mail, or doesn’t; strangers aren’t asked', records: 10, sourceOnly: true,
  beside: () => Promise.resolve({ options: { updates: { isBuilt: true, manifest: { version: '0.3.0', bugs: { email: TO } } } }, stop: () => Promise.resolve() }),
  async run(stage) {
    await addDemoInterface(stage.site.ada, new Client(stage.site.url), stage.site);
    await inTheApp(stage);
    await fromTheMenu(stage);
    await whenNothingLoads(stage);
    await forGuests(stage);
    await inTheSetup(stage);
  },
};
