import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const PROGRAM = 'Small Helper 1.2';
const TOKEN = 'Assistant for the weekly report';
interface Answer { status: number; result?: { instructions?: string; isError?: boolean; content?: { text: string }[] } }
interface AiState { isOn: boolean; instructions: string; groups: Record<string, boolean> }

/** What a program with an AI does: nothing but `fetch` with a token. */
async function ask({ site }: Stage, secret: string, method: string, params: object): Promise<Answer> {
  const answer = await fetch(`${site.url}/mcp`, {
    method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  return { status: answer.status, ...await answer.json().catch(() => ({})) as object };
}
async function use(stage: Stage, secret: string, name: string, args: object): Promise<string> {
  const { result } = await ask(stage, secret, 'tools/call', { name, arguments: args });
  const said = result?.content?.map(({ text }) => text).join('\n') ?? '';
  assert(result && !result.isError, `${name}: ${said}`);
  return said;
}
const settings = ({ site }: Stage): Promise<AiState> => site.ada.send<AiState>('GET', '/ai/settings');
const dialog = (page: Page): Locator => page.getByRole('dialog', { name: 'Instructions for every AI' });

export const ai: Flow = {
  name: 'an admin opens the door for an AI, a small program reads and changes a record, and everybody can see that it did', records: 20,
  async run(stage) {
    const { site: { ada, baseId } } = stage;
    const page = await stage.signIn('ada', '/account');
    const elsewhere: string[] = [];
    page.on('request', (request) => { if (/^(?:https?|wss?):/.test(request.url()) && new URL(request.url()).host !== new URL(stage.site.url).host) elsewhere.push(request.url()); });

    const tokens = page.getByRole('region', { name: 'API tokens' });
    await tokens.getByText('Programs with an AI can’t connect at the moment.').waitFor();
    await tokens.getByRole('link', { name: 'Change this in the settings for AI' }).click();
    await openDoor(stage, page);
    await instructionsOfAll(stage, page);
    const secret = await makeToken(stage, page);
    await work(stage, secret);
    await traces(stage, page);
    await ofBase(stage, page);
    await small(stage, page);
    assert.deepEqual(elsewhere, [], 'Something was loaded from another server');

    // Somebody who doesn't manage the settings isn't told about them, and nothing looks broken.
    await ada.send('PATCH', '/ai/settings', { isOn: false });
    assert.equal((await ask(stage, secret, 'ping', {})).status, 404);
    await ada.send('PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: stage.site.benId }, scope: { level: 'base', id: baseId }, role: 'owner' });
    const ben = await stage.signIn('ben', `/${baseId}/access`);
    await ben.getByRole('button', { name: 'AI', exact: true }).click();
    await ben.getByText('Titles are short.').waitFor();
    await ben.getByRole('button', { name: 'Change the instructions' }).waitFor();
    assert.equal(await ben.getByText('at the moment').count() + await ben.getByRole('alert').count(), 0);
    await ben.goto(`${stage.site.url}/admin/ai`);
    await ben.getByRole('heading', { name: 'Users and settings' }).waitFor();
    assert.equal(await ben.getByLabel('Programs with an AI may connect').count(), 0);
  },
};

/** Only with the keyboard. */
async function openDoor(stage: Stage, page: Page): Promise<void> {
  const box = (name: string): Locator => page.getByRole('checkbox', { name: new RegExp(`^${name}`) });
  const door = box('Programs with an AI may connect');
  await door.focus();
  assert.equal(await door.isChecked(), false, 'It is closed at first');
  assert.deepEqual([await box('Publish').isChecked(), await box('Scripts').isChecked()], [false, false]);
  assert.equal(await page.getByRole('button', { name: 'Copy the address' }).count(), 0);
  await page.keyboard.press('Space');
  const [read, automations, publish] = [box('Read'), box('Automations'), box('Publish')];
  const reach = async (goal: Locator): Promise<void> => {
    for (let step = 0; step < 30; step += 1) { if (await goal.evaluate((one) => one.matches(':focus'))) return; await page.keyboard.press('Tab'); }
    throw new Error('The keyboard doesn\'t get there');
  };
  await reach(read);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.getByText('query_records', { exact: true }).waitFor();
  await reach(automations);
  await page.keyboard.press('Space');
  await page.getByText('Only possible together with “Automations”.').waitFor();
  assert.equal(await box('Scripts').isDisabled(), true);
  await page.keyboard.press('Space');
  assert.equal(await box('Scripts').isDisabled(), false);
  await reach(publish);
  await page.keyboard.press('Space');

  // The server can't be reached: nothing may look as if it had been saved.
  // One way in between for all of this: taking one away and putting in the next leaves a moment without any, and then it is saved.
  let answer: 'none' | 'question' | 'real' = 'none';
  const question = { status: 403, json: { error: { code: 'passwordNeeded', message: 'Enter your password again.', path: [] } } };
  await page.route('**/ai/settings', async (route) => {
    if (answer === 'none') return route.abort();
    if (answer === 'real') return route.continue();
    answer = 'real';
    return route.fulfill(question);
  });
  await page.keyboard.press('Enter');
  await page.getByRole('alert').getByText('The server cannot be reached.').waitFor();
  await page.getByText('Not saved yet.').waitFor();
  assert.equal(await page.getByText(/^Saved\./).count(), 0);

  // Ada has only just signed in, so the question for the password is put on the way. Without it nothing is saved either.
  const password = page.getByRole('dialog', { name: 'Enter your password again' });
  answer = 'question';
  await page.keyboard.press('Enter');
  await password.waitFor();
  await page.keyboard.press('Escape');
  await password.waitFor({ state: 'detached' });
  await page.getByText('Not saved yet.').waitFor();
  assert.equal((await settings(stage)).isOn, false);
  answer = 'question';
  await reach(publish);
  await page.keyboard.press('Enter');
  await password.waitFor();

  // While it stands there, somebody else closes a group. It stays closed.
  await stage.site.ada.send('PATCH', '/ai/settings', { groups: { structure: false } });
  await page.keyboard.type(PEOPLE[0].password);
  await page.keyboard.press('Enter');
  await page.getByText('Saved. Somebody else changed something here too.').waitFor();
  assert.equal(await box('Change structure').isChecked(), false);
  assert.deepEqual(await settings(stage).then(({ isOn, groups }) => ({ isOn, ...groups })), { isOn: true, read: true, records: true, structure: false, automations: true, publishing: true, scripts: false });

  await page.getByRole('button', { name: 'Copy the address' }).click();
  const address = `${stage.site.url}/mcp`;
  await until(() => page.evaluate('navigator.clipboard.readText()'), (text) => text === address, 'The address is on the clipboard');
  await page.getByRole('button', { name: 'Copy the command' }).click();
  await until(() => page.evaluate('navigator.clipboard.readText()'), (text) => text === `claude mcp add --transport http toastable ${address} --header "Authorization: Bearer YOUR_TOKEN"`, 'The command is on the clipboard');
}

async function instructionsOfAll(stage: Stage, page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Write instructions' }).click();
  const text = dialog(page).getByRole('textbox');
  await text.fill('x'.repeat(10_001));
  await dialog(page).getByText('Too long: 10,001 of 10,000 characters.').waitFor();
  assert.equal(await dialog(page).getByRole('button', { name: 'Save' }).isDisabled(), true);
  await text.fill('Write in short sentences.');
  await stage.site.ada.send('PATCH', '/ai/settings', { instructions: 'Hers, written in between.' });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await dialog(page).getByRole('alert').getByText('Hers, written in between.').waitFor();
  assert.equal((await settings(stage)).instructions, 'Hers, written in between.', 'Nobody writes over a text they haven\'t seen');
  assert.equal(await text.inputValue(), 'Write in short sentences.');
  await dialog(page).getByRole('button', { name: 'Replace it with mine' }).click();
  await dialog(page).waitFor({ state: 'detached' });
  assert.equal((await settings(stage)).instructions, 'Write in short sentences.');
}

async function makeToken(stage: Stage, page: Page): Promise<string> {
  await page.goto(`${stage.site.url}/account`);
  await page.getByRole('button', { name: 'New token' }).click();
  await page.getByLabel('Name', { exact: true }).fill(TOKEN);
  await page.getByLabel('Productions').check();
  const [writes, scripts] = [page.getByLabel('May change things'), page.getByLabel('May write scripts')];
  assert.equal(await scripts.isDisabled(), true, 'Only together with changing');
  await writes.check();
  await scripts.check();
  await page.getByText('can read every secret that you may use').waitFor();
  await page.getByText('Programs with an AI can’t write scripts at the moment').waitFor();
  await writes.uncheck();
  assert.deepEqual([await scripts.isChecked(), await scripts.isDisabled()], [false, true]);
  await writes.check();
  assert.equal(await scripts.isChecked(), false, 'It doesn\'t come back by itself');
  await scripts.check();
  await page.getByRole('button', { name: 'Create token' }).click();
  const shown = page.getByRole('dialog', { name: 'Copy your API token' });
  const secret = await shown.getByLabel('Secret').inputValue();
  await shown.getByRole('button', { name: 'Close' }).last().click();
  await page.getByText('May change things and write scripts').waitFor();
  assert.equal(await page.getByText('Used by an AI').count(), 0);
  return secret;
}

async function work(stage: Stage, secret: string): Promise<void> {
  const place = { base_id: stage.site.baseId, table_id: stage.site.tables.projects.id };
  const [first] = await stage.records();
  const hello = await ask(stage, secret, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Small Helper', version: '1.2' } });
  assert(hello.result?.instructions?.includes('Write in short sentences.'), 'The AI gets the instructions');
  assert((await use(stage, secret, 'query_records', { ...place, fields: ['Title'], limit: 1 })).includes(String(first?.fields[stage.fieldId('Title')])));
  await use(stage, secret, 'update_records', { ...place, records: [{ id: first?.id, fields: { Title: 'Changed by the assistant' } }] });
}

async function traces(stage: Stage, page: Page): Promise<void> {
  await page.reload();
  await page.getByRole('listitem').filter({ hasText: TOKEN }).getByText(`Used by an AI just now · Calls itself “${PROGRAM}” · 2 calls in 30 days`).waitFor();
  await page.goto(`${stage.site.url}/admin/ai`);
  const one = page.getByRole('region', { name: 'Connected in the last 30 days' }).getByRole('listitem');
  await one.getByText(`Ada Lund · Calls itself “${PROGRAM}”`).waitFor();
  await one.getByText('Last used just now · 2 calls in 30 days').waitFor();
  assert.equal(await one.getByText('Token removed').count(), 0);
  const { tokens } = await stage.site.ada.send<{ tokens: { id: string }[] }>('GET', '/me/tokens');
  const spare = await stage.site.ada.send<{ id: string; secret: string }>('POST', '/me/tokens', { name: 'Only for a moment', baseIds: [stage.site.baseId], canWrite: false });
  await ask(stage, spare.secret, 'initialize', { protocolVersion: '2025-06-18', capabilities: {} });
  await use(stage, spare.secret, 'list_bases', {});
  await stage.site.ada.send('DELETE', `/me/tokens/${spare.id}`);
  assert.equal(tokens.length, 1);
  await page.reload();
  const removed = one.filter({ hasText: 'Only for a moment' });
  await removed.getByText('Token removed').waitFor();
  await removed.getByText('Didn’t say its name').waitFor();

  const [first] = await stage.records();
  await page.goto(`${stage.site.url}${stage.projects}/${first?.id}`);
  await panel(page).getByRole('button', { name: 'History' }).or(panel(page).getByRole('tab', { name: 'History' })).first().click();
  await panel(page).getByText(`Ada Lund changed Title through an AI (token “${TOKEN}”) just now`).waitFor();
}

async function ofBase(stage: Stage, page: Page): Promise<void> {
  const { ada, baseId } = stage.site;
  const now = async (): Promise<string> => (await ada.send<{ text: string }>('GET', `/bases/${baseId}/ai-instructions`)).text;
  await page.goto(`${stage.site.url}/${baseId}/access`);
  await page.getByRole('button', { name: 'AI', exact: true }).click();
  await page.getByText('no secret from people who can read the base').waitFor();
  assert.equal(await page.getByText('at the moment').count(), 0, 'The door is open, so there is nothing to say about it');
  await page.getByRole('button', { name: 'Write instructions' }).click();
  await dialog(page).getByRole('textbox').fill('Titles are short.');
  await ada.send('PUT', `/bases/${baseId}/ai-instructions`, { text: 'Hers about this base.' });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await dialog(page).getByRole('alert').getByText('Hers about this base.').waitFor();
  assert.equal(await now(), 'Hers about this base.');
  await dialog(page).getByRole('button', { name: 'Replace it with mine' }).click();
  await dialog(page).waitFor({ state: 'detached' });
  await page.getByRole('main').getByText('Titles are short.').waitFor();
  assert.equal(await now(), 'Titles are short.');
}

/** The narrowest phone, light and dark. */
async function small(stage: Stage, page: Page): Promise<void> {
  const { ada, baseId, url } = stage.site;
  const { secret, id } = await ada.send<{ id: string; secret: string }>('POST', '/me/tokens', { name: 'Averyveryverylongnamewithoutanyspaceinitthatgoesonandonandonandonandon', baseIds: [baseId], canWrite: true });
  const [first] = await stage.records();
  await ask(stage, secret, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'P'.repeat(80), version: '1' } });
  await use(stage, secret, 'update_records', { base_id: baseId, table_id: stage.site.tables.projects.id, records: [{ id: first?.id, fields: { Title: 'Once more' } }] });
  await page.setViewportSize({ width: 320, height: 700 });
  const places: [string, (() => Promise<void>) | null, string | RegExp][] = [
    ['/admin/ai', null, /^Averyvery/], ['/account', () => page.getByRole('button', { name: 'New token' }).click(), 'May write scripts'],
    [`/${baseId}/access`, () => page.getByRole('button', { name: 'AI', exact: true }).click(), 'Titles are short.'],
    [`${stage.projects}/${first?.id}`, () => panel(page).getByRole('button', { name: 'History' }).or(panel(page).getByRole('tab', { name: 'History' })).first().click(), /Averyvery/],
  ];
  const grounds = new Set<unknown>();
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [path, open, text] of places) {
      await page.goto(`${url}${path}`);
      await open?.();
      await page.getByText(text).first().waitFor();
      await fits(page);
      // Parts of the page that scroll by themselves would hide it from the page as a whole.
      const wide = await page.evaluate(`[...document.querySelectorAll('main, main section, main form, aside, aside *')].filter((one) => one.scrollWidth > one.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(one).overflowX)).map((one) => one.className)`);
      assert.deepEqual(wide, [], `${path} scrolls to the side`);
    }
    grounds.add(await page.evaluate('getComputedStyle(document.body).backgroundColor'));
  }
  assert.equal(grounds.size, 2);
  await page.emulateMedia({ colorScheme: null });
  await ada.send('DELETE', `/me/tokens/${id}`);
}
