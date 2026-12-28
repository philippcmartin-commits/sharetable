import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { inventedMailServer } from '../../../packages/server/test/mail/inventedServer.ts';
import type { Taken } from '../../../packages/server/test/mail/inventedServer.ts';
import { PEOPLE } from '../demoData.ts';
import { fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { addStep, listed, newAutomation, pick, saved, settings, step } from './automation.ts';

const [ADA, BEN] = PEOPLE;
const NAME = 'Tell the client';
const TITLE = 'Winter <b>booklet</b>, *new*';
/** Sends nothing on. */
let post: Awaited<ReturnType<typeof inventedMailServer>>;
const mails = (count: number): Promise<Taken[]> => until(() => Promise.resolve(post.taken), ({ length }) => length >= count, `Mail number ${count} has to arrive`).then((all) => { assert.equal(all.length, count); return all; });
const begin = (stage: Stage, title: string): Promise<unknown> => stage.site.ada.send('POST', `${stage.projectsApi}/records`, { records: [{ fields: { [stage.fieldId('Title')]: title } }] });

export const automationMail: Flow = {
  name: 'an automation tells a person and sends an email: tested without sending, sent to oneself, published, sent once, and only by whoever has the right', records: 5,
  async beside() { post = await inventedMailServer(); return { options: {}, stop: () => post.stop() }; },
  async run(stage) {
    const page = await stage.signIn('ada', `/${stage.site.baseId}/automations`);
    await newAutomation(page, NAME);
    await page.getByRole('button', { name: /^When a record is created/ }).click();
    await settings(page).getByLabel('Table', { exact: true }).selectOption({ label: 'Projects' });
    await writeNotice(page);
    await writeEmail(page);
    await saved(page);
    await withoutServer(stage, page);
    await testIt(page);
    await publishIt(stage, page);
    await readIt(stage);
    await withoutRight(stage);
    await phone(stage);
  },
};
async function writeNotice(page: Page): Promise<void> {
  const place = settings(page);
  await addStep(page, 'at the beginning', 'Notify people');
  await place.getByRole('button', { name: /^People and groups/ }).click();
  await page.getByRole('option', { name: BEN.name }).click();
  await page.keyboard.press('Escape');
  await place.getByRole('textbox', { name: 'Text', exact: true }).click();
  await page.keyboard.type('Have a look at ');
  await page.keyboard.press('Alt+ArrowDown');
  await pick(page, 'Start', 'The record', 'Title');
}
async function writeEmail(page: Page): Promise<void> {
  const place = settings(page);
  const write = async (name: string, text: string): Promise<void> => { await place.getByRole('textbox', { name, exact: true }).click(); await page.keyboard.type(text); };
  await addStep(page, 'after 1 Notify people', 'Send an email');
  await write('To', 'kim@example.com, lee@example.com');
  await write('Subject', 'News about ');
  await page.keyboard.press('Alt+ArrowDown');
  await pick(page, 'Start', 'The record', 'Title');
  await write('Text', '**Hello**, we begin with ');
  await page.keyboard.press('Alt+ArrowDown');
  await pick(page, 'Start', 'The record', 'Title');
}
async function withoutServer({ site: { ada } }: Stage, page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Publish and switch on' }).click();
  await page.getByText('No mail server is entered').first().waitFor();
  await ada.send('PUT', '/mail-server', { host: '127.0.0.1', port: post.port, encryption: 'none', user: null, sender: { address: 'tables@example.com', name: 'Studio' }, appAddress: null });
}
async function testIt(page: Page): Promise<void> {
  await step(page, 'Send an email').click();
  await page.getByRole('button', { name: 'Test', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Nobody gets an email or a notification from a test.').waitFor();
  await dialog.getByRole('button', { name: /^Record/ }).click();
  await page.getByRole('option').first().click();
  await dialog.getByRole('button', { name: 'Test', exact: true }).click();
  const mail = settings(page).getByRole('region', { name: 'The email' });
  await mail.getByText('kim@example.com, lee@example.com').waitFor();
  assert.equal(await mail.locator('strong').innerText(), 'Hello');
  assert.equal(post.taken.length, 0, 'A test sends nothing');
  await settings(page).getByRole('button', { name: 'Send to me' }).click();
  assert.equal((await mails(1))[0]?.to, ADA.email);
}
async function publishIt(stage: Stage, page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Publish and switch on' }).click();
  await page.getByText('On. What you see here is what runs.').waitFor();
  await begin(stage, TITLE);
  const [, first, second] = await mails(3);
  assert.deepEqual([first?.to, second?.to].sort(), ['kim@example.com', 'lee@example.com']);
  assert.equal(first?.subject, `News about ${TITLE}`);
  assert(first.html?.includes('<strong>Hello</strong>, we begin with Winter &lt;b&gt;booklet&lt;/b&gt;, *new*'), 'The title stays a text');
  await until(async () => (await listed(stage, NAME))?.lastRun?.status, (now) => now === 'succeeded', 'The run is over');

  await page.goto(`${stage.site.url}/${stage.site.baseId}/automations/${(await listed(stage, NAME))?.id ?? ''}/runs`);
  await page.getByRole('button', { name: /Winter/ }).or(page.getByRole('link', { name: /Winter/ })).first().click();
  const run = page.getByRole('article', { name: `Run of ${NAME}` });
  await run.locator('summary').filter({ hasText: 'Send an email' }).click();
  const got = run.getByRole('region', { name: 'Who got it' });
  for (const address of ['kim@example.com', 'lee@example.com']) await got.getByRole('listitem').filter({ hasText: address }).getByText('Sent', { exact: true }).waitFor();
}
async function readIt(stage: Stage): Promise<void> {
  const ben = await stage.signIn('ben');
  const bell = ben.getByRole('button', { name: /^Notifications, \d+ unread$/ });
  const unread = async (): Promise<number> => Number(/\d+/.exec(await bell.getAttribute('aria-label') ?? '')?.[0]);
  const before = await unread();
  await bell.click();
  await ben.getByRole('button', { name: `Have a look at ${TITLE}` }).click();
  await panel(ben).getByText(TITLE).first().waitFor();
  // The demo gave Ben others, which stay unread.
  await until(unread, (now) => now === before - 1, 'The message is read');
  await ben.close();
}
async function withoutRight(stage: Stage): Promise<void> {
  const { site: { ada, baseId, benId } } = stage;
  await ada.send('PUT', `/bases/${baseId}/permissions`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, permission: 'automation.edit' });
  const ben = await stage.signIn('ben', `/${baseId}/automations/${(await listed(stage, NAME))?.id ?? ''}`);
  await step(ben, 'Send an email').click();
  await settings(ben).getByText('You can read this email but not change it').waitFor();
  await settings(ben).getByText('kim@example.com, lee@example.com').first().waitFor();
  assert.equal(await settings(ben).getByRole('textbox', { name: 'To', exact: true }).count(), 0);
  await ben.getByRole('button', { name: 'Add a step after 2 Send an email' }).click();
  await ben.getByRole('menuitem', { name: 'Notify people' }).waitFor();
  assert.equal(await ben.getByRole('menuitem', { name: 'Send an email' }).count(), 0, 'It is not offered');
  await ben.keyboard.press('Escape');
  await ben.close();
}
async function phone(stage: Stage): Promise<void> {
  const page = await stage.page({ width: 390, height: 844 }, { locale: 'de-DE' });
  await page.goto(stage.site.url);
  await page.getByLabel('E-Mail').fill(ADA.email);
  await page.getByLabel('Passwort').fill(ADA.password);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await page.getByRole('heading', { name: 'Arbeitsbereiche' }).waitFor();
  await page.goto(`${stage.site.url}/${stage.site.baseId}/automations/${(await listed(stage, NAME))?.id ?? ''}`);
  await step(page, 'E-Mail senden').click();
  await page.getByRole('textbox', { name: 'Betreff', exact: true }).waitFor();
  await fits(page);
}
