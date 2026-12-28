import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { fits } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { choose, titled } from './formBuild.ts';

const [ADA] = PEOPLE;
const PHONE = { width: 320, height: 640 };
export const formLink: Flow = {
  name: 'a form is published by link and filled in without a login on a phone, with a mistake and a file, until the link is switched off', records: 60,
  async run(stage) {
    const viewId = await form(stage);
    const page = await stage.signIn('ada', `${stage.projects}/${viewId}`);
    const address = await publish(page);
    await fillIn(stage, address);
    await changeAndClose(stage, page, address);
  },
};
async function form(stage: Stage): Promise<string> {
  const { tables, ada } = stage.site;
  const [name] = tables.clients.fieldIds;
  const ask = (field: string, more: object = {}) => ({ fieldId: stage.fieldId(field), required: false, help: '', showIf: null, asked: true, linkChoices: null, ...more });
  const config = { type: 'form', title: 'Tell us your idea', intro: '', thanks: 'We read it soon.', sendLabel: '', again: true, mayPrefill: true, fields: [
    ask('Title', { required: true }), ask('Budget'), ask('Client', { label: 'Company', linkChoices: { match: 'all', items: [{ fieldId: name, operator: 'isNotEmpty' }] } }), ask('Files'), ask('Lead')] };
  return (await ada.send('POST', `${stage.projectsApi}/views`, { name: 'Ideas', personal: false, config })).id;
}
async function publish(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Links', exact: true }).click();
  await page.getByRole('button', { name: 'New link' }).click();
  const dialog = page.getByRole('dialog', { name: 'New link' });
  await dialog.getByText('“Company” shows Clients').waitFor();
  await dialog.getByLabel('Name').fill('Website');
  await dialog.getByRole('button', { name: 'Create link' }).click();
  const [password, ready] = [page.getByLabel('Password'), page.getByRole('dialog', { name: 'The link is ready' })];
  await password.or(ready).first().waitFor();
  if (await password.count() > 0) { await password.fill(ADA.password); await page.keyboard.press('Enter'); }
  const address = await ready.getByLabel('Address of the form').inputValue();
  await ready.getByRole('button', { name: 'Copy link' }).click();
  await ready.getByText('Copied.').waitFor();
  assert.equal(await page.evaluate('navigator.clipboard.readText()'), address);
  await ready.getByRole('button', { name: 'Close' }).last().click();
  await page.getByText('0 answers').waitFor();
  return address;
}
async function fillIn(stage: Stage, address: string): Promise<void> {
  const page = await stage.page(PHONE);
  const secret = address.split('#')[1] ?? '';
  assert(secret.length > 20, 'The address has a secret');
  const asked: string[] = [];
  page.on('request', (request) => { const { pathname } = new URL(request.url()); if (pathname.startsWith('/api/')) asked.push(pathname); assert(!request.url().includes(secret), 'The secret is in an address'); });
  await page.goto(address.replace('#', '?Budget=lots#'));
  await page.getByRole('heading', { name: 'Tell us your idea' }).waitFor();
  assert.equal(await page.title(), 'Tell us your idea');
  await fits(page);
  assert.equal(await page.getByText('Lead').count(), 0, 'A stranger is asked for a person');
  // From the address, and checked like something typed.
  assert.equal(await page.getByLabel('Budget').inputValue(), 'lots');
  const send = page.getByRole('button', { name: 'Send', exact: true });
  await send.click();
  await page.getByText('This question needs an answer').waitFor();
  await page.getByText('2 questions need another look.').waitFor();
  await page.getByLabel('Title').fill('Sent by a stranger');
  await page.getByLabel('Budget').fill('100');
  await choose(page, 'Company', /^Harbour .* 1$/, 'harb');
  const files = page.locator('input[type=file]');
  await files.setInputFiles(['plan', 'wrong'].map((name) => ({ name: `${name}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`${name} for the idea`) })));
  await page.getByText('2 files are here').waitFor();
  await page.getByRole('button', { name: 'Take out wrong.txt' }).click();
  await fits(page);
  await send.click();
  await page.getByText('We read it soon.').waitFor();
  const [record, ...others] = await titled(stage, 'Sent by a stranger');
  assert(record && others.length === 0, 'One answer is one record');
  assert.equal(record.fields[stage.fieldId('Budget')], 100);
  assert.deepEqual((record.fields[stage.fieldId('Files')] as { filename: string }[]).map(({ filename }) => filename), ['plan.txt']);
  assert.deepEqual([...new Set(asked)].filter((path) => !path.startsWith('/api/v1/forms/')), [], 'The page asks for more than its form');
  assert.deepEqual(await page.evaluate('[localStorage.length, sessionStorage.length, document.cookie]'), [0, 0, ''], 'The page keeps something in the browser');
  await page.getByRole('button', { name: 'Fill in another one' }).click();
  await page.getByLabel('Title').waitFor();
  assert.equal(await page.getByLabel('Title').inputValue(), '');
}
async function changeAndClose(stage: Stage, page: Page, address: string): Promise<void> {
  await page.getByRole('dialog', { name: 'Links to this form' }).getByRole('button', { name: 'Close' }).last().click();
  await page.getByLabel('Title', { exact: true }).fill('A better title');
  await page.getByRole('status').filter({ hasText: /^Saved$/ }).waitFor();
  await page.getByRole('button', { name: 'Links', exact: true }).click();
  await page.getByText('1 answer', { exact: true }).waitFor();
  const stranger = await stage.page(PHONE);
  await stranger.goto(address);
  await stranger.getByRole('heading', { name: 'Tell us your idea' }).waitFor();
  await page.getByRole('button', { name: 'Publish again' }).click();
  await page.getByRole('dialog', { name: 'Publish the form again' }).getByRole('button', { name: 'Publish again' }).click();
  await page.getByText('The link shows the form as it is now.').waitFor();
  await stranger.reload();
  await stranger.getByRole('heading', { name: 'A better title' }).waitFor();
  await page.getByRole('button', { name: 'Switch off Website' }).click();
  await page.getByText('Switched off', { exact: true }).waitFor();
  // Somebody who had it open already: what they typed stays on the screen.
  await stranger.getByLabel('Title').fill('Too late');
  await stranger.getByRole('button', { name: 'Send', exact: true }).click();
  await stranger.getByRole('alert').waitFor();
  assert.equal(await stranger.getByLabel('Title').inputValue(), 'Too late');
  assert.equal((await titled(stage, 'Too late')).length, 0);
  // Switched off and never there say the same.
  const closed = [];
  for (const at of [address, `${address.slice(0, -4)}abcd`, address.replace(/#.*/, '')]) {
    const other = await stage.page(PHONE);
    await other.goto(at);
    await other.getByRole('heading', { name: 'This form is closed' }).waitFor();
    await fits(other);
    closed.push(await other.locator('body').innerText());
  }
  assert.equal(new Set(closed).size, 1, 'A link that is off can be told from one that never was');
}
