import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { cell, fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA] = PEOPLE;
const PHONE = { width: 360, height: 740 };
const NAME = 'Harbour helpers';

export const linkEditing: Flow = {
  name: 'a whole base is shared by one link that lets people change something: without an account they change, make and delete records, the base sees with which link, and switched off it takes nothing more', records: 40,
  async run(stage) {
    const { ada } = stage.site;
    const title = stage.fieldId('Title');
    await ada.send('PATCH', '/settings', { viewLinks: true });
    const own = await stage.signIn('ada', stage.projects);
    await isOffAtFirst(own);
    await ada.send('PATCH', '/settings', { viewLinksMayChange: true });
    const address = await share(own);

    const page = await stage.page();
    const asked = new Set<string>();
    page.on('request', (request) => {
      const { pathname, href } = new URL(request.url());
      if (href.includes('/v#') === false && href.includes(address.split('#')[1] ?? address)) stage.problems.push(`The secret is in the address of ${pathname}`);
      if (pathname.startsWith('/api/')) asked.add(pathname);
    });
    await page.goto(address);
    await goTo(page, 'Projects');
    const first = await firstOf(stage);
    await cell(page, 0, 0).click();
    await page.keyboard.type('Typed without an account');
    await page.keyboard.press('Enter');
    await until(() => valueOf(stage, first, title), (now) => now === 'Typed without an account', 'What a stranger typed is saved');
    await page.keyboard.press('ControlOrMeta+z');
    await until(() => valueOf(stage, first, title), (now) => now !== 'Typed without an account', 'A stranger takes back what they did');
    await page.keyboard.press('ControlOrMeta+y');
    await until(() => valueOf(stage, first, title), (now) => now === 'Typed without an account', 'And does it again');
    await atTheSameTime(stage, page, first);
    await chooseClient(stage, page, first);
    await makeAndDelete(stage, page);
    await onPhone(stage, address, first);
    assert.deepEqual([...asked].filter((path) => !path.startsWith('/api/v1/view/')), [], 'The page asks for more than the link gives');
    assert.equal(await page.evaluate('document.cookie'), '', 'The page has a cookie');

    await own.goto(`${stage.site.url}${stage.projects}/${first}`);
    await panel(own).getByRole('tab', { name: 'History' }).click();
    await panel(own).getByText(`Somebody with the link “${NAME}”`).first().waitFor();
    await switchOff(stage, own, page, first);
  },
};
const goTo = (page: Page, name: string): Promise<void> => page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true }).click();
/** The record in the first row, for whoever sees all of them in the order of the table. */
const firstOf = async (stage: Stage): Promise<string> => { const [one] = await stage.records(); assert(one, 'The demo has projects'); return one.id; };
const valueOf = async (stage: Stage, id: string, field: string): Promise<unknown> => (await stage.records()).find((one) => one.id === id)?.fields[field];

async function openWindow(page: Page): Promise<ReturnType<Page['getByRole']>> {
  await page.getByRole('button', { name: 'More about the base Productions' }).click();
  await page.getByRole('menuitem', { name: 'Share by link…' }).click();
  return page.getByRole('dialog', { name: 'Share “Productions” by link' });
}
/** Whoever may change the settings is told where. */
async function isOffAtFirst(page: Page): Promise<void> {
  const dialog = await openWindow(page);
  assert.equal(await dialog.getByRole('checkbox', { name: 'Not only look, but also change something' }).isDisabled(), true, 'A new installation lets strangers change something');
  await dialog.getByRole('link', { name: 'Allow it in the settings, under “Interfaces by link”' }).waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
}
async function share(page: Page): Promise<string> {
  const dialog = await openWindow(page);
  await dialog.getByRole('textbox', { name: 'Name' }).fill(NAME);
  const change = dialog.getByRole('checkbox', { name: 'Not only look, but also change something' });
  assert.equal(await change.isChecked(), false, 'Changing something is on without being asked for');
  await change.check();
  for (const name of ['Create records', 'Move records to the trash']) await dialog.getByRole('checkbox', { name }).check();
  await dialog.getByRole('button', { name: 'Look at what it gives out' }).click();
  const shown = page.getByRole('dialog', { name: 'This is what the link gives out' });
  const password = page.getByRole('dialog').getByLabel('Password', { exact: true });
  await password.or(shown).first().waitFor();
  if (await password.count() > 0) { await password.fill(ADA.password); await page.keyboard.press('Enter'); }
  await shown.getByRole('heading', { name: 'Everybody with the link can change' }).waitFor();
  assert.equal(await shown.getByText('They create records.').count(), 2, 'Both tables are said to take new records');
  assert.match(await shown.getByText('They fill in').last().innerText(), /Title, Status/);
  await shown.getByRole('button', { name: 'Create link' }).click();
  const ready = page.getByRole('dialog', { name: 'The link is ready' });
  const address = await ready.getByLabel('Address to look at the interface').inputValue();
  await ready.getByRole('button', { name: 'Close' }).last().click();
  // Whoever asks again hears of it, instead of making a second one without knowing.
  const again = await openWindow(page);
  await again.getByText(`“${NAME}”, a link is open`).waitFor();
  await again.getByRole('button', { name: 'Cancel' }).click();
  return address;
}
/** Nobody tells a stranger that somebody else was faster, but nothing is overwritten. */
async function atTheSameTime(stage: Stage, page: Page, id: string): Promise<void> {
  const title = stage.fieldId('Title');
  await cell(page, 0, 0).dblclick();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('From outside');
  await stage.site.ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id, fields: { [title]: 'From inside' } }] });
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Someone else was faster' });
  await dialog.getByText('From inside').waitFor();
  assert.equal(await valueOf(stage, id, title), 'From inside', 'Something was overwritten in silence');
  await dialog.getByRole('button', { name: 'Save mine' }).click();
  await until(() => valueOf(stage, id, title), (now) => now === 'From outside', 'What was chosen is saved');
}
/** Records of another table, found by name from two letters on. */
async function chooseClient(stage: Stage, page: Page, id: string): Promise<void> {
  const now = async (): Promise<string> => JSON.stringify(await valueOf(stage, id, stage.fieldId('Client')));
  const other = (await now()).includes('Lantern') ? 'Harbour' : 'Lantern';
  await cell(page, 0, 0).click();
  await page.keyboard.press('Space');
  await panel(page).getByRole('button', { name: 'Client, change' }).click();
  const search = page.getByRole('combobox', { name: 'Search in Client' });
  await page.getByText('Type at least two letters to search.').waitFor();
  await search.fill(other.slice(0, 3).toLowerCase());
  await page.getByRole('option', { name: new RegExp(`^${other}`) }).first().click();
  await until(now, (value) => value.includes(other), 'The client is another one');
  // Looking stays, and nothing else: no people to choose from, no files to add, no comments, no history.
  assert.deepEqual([await panel(page).getByRole('button', { name: 'Lead, change' }).count(), await panel(page).locator('input[type=file]').count(), await panel(page).getByRole('tab', { name: /Comments|History/ }).count()], [0, 0, 0], 'A stranger is offered what is never for them');
  await panel(page).getByRole('button', { name: /^Close/ }).click();
}
async function makeAndDelete(stage: Stage, page: Page): Promise<void> {
  const { length } = await stage.records();
  await page.getByRole('button', { name: 'New record' }).first().click();
  const all = await until(() => stage.records(), (now) => now.length === length + 1, 'A stranger makes a record');
  await until(() => page.evaluate('document.activeElement?.matches("input, textarea")'), (isReady) => isReady === true, 'The new record can be named at once');
  await page.keyboard.type('Brought from outside');
  await page.keyboard.press('Enter');
  const made = all.at(-1)?.id ?? '';
  await until(() => valueOf(stage, made, stage.fieldId('Title')), (now) => now === 'Brought from outside', 'And gives it a name');
  await page.getByText('Brought from outside').first().click();
  await page.keyboard.press('Space');
  await panel(page).getByRole('button', { name: 'More for this record' }).click();
  await page.getByRole('menuitem', { name: 'Delete record' }).click();
  await page.getByRole('dialog', { name: 'Delete this record?' }).getByRole('button', { name: 'Delete record' }).click();
  await until(() => stage.records(), (now) => now.length === length, 'It is in the trash');
}
async function onPhone(stage: Stage, address: string, id: string): Promise<void> {
  const page = await stage.page(PHONE);
  await page.goto(address);
  await goTo(page, 'Projects');
  await page.getByRole('article').filter({ hasText: 'From outside' }).first().click();
  await fits(page);
  const field = panel(page).getByRole('textbox', { name: 'Title' });
  await field.fill('From a phone');
  await field.press('Enter');
  await until(() => valueOf(stage, id, stage.fieldId('Title')), (now) => now === 'From a phone', 'It works on a phone');
}
/** The one who writes at that moment is told, and nothing of it is saved. */
async function switchOff(stage: Stage, own: Page, page: Page, id: string): Promise<void> {
  const title = stage.fieldId('Title');
  await page.getByText('Meadow calendar 40').click();
  await page.keyboard.press('ControlOrMeta+Home');
  await page.evaluate('document.dispatchEvent(new Event("visibilitychange"))');
  await page.getByText('From a phone').first().waitFor();
  await cell(page, 0, 0).click();
  await page.keyboard.type('Too late');
  const again = await openWindow(own);
  await again.getByRole('button', { name: `Links of ${NAME}` }).click();
  await own.getByText('People can change something and move records to the trash.').waitFor();
  await own.getByRole('button', { name: `Switch off ${NAME}` }).click();
  await own.getByText('Switched off', { exact: true }).waitFor();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'This link isn\'t open' }).waitFor();
  // What was typed isn't lost for the one who typed it.
  await page.getByText('Too late').waitFor();
  assert.equal(await valueOf(stage, id, title), 'From a phone', 'Something was saved with a link that is off');
}
