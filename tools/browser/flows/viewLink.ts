import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { readProject } from '../../files.ts';
import { Client } from '../client.ts';
import { PEOPLE } from '../demoData.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const [ADA] = PEOPLE;
const PHONE = { width: 360, height: 740 };
const PASSWORD = 'nine quiet lanterns';
/** The smallest picture there is. */
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
/** What a page of the browser asks the server for, and that the secret is in none of the addresses. */
interface Watched { page: Page; asked: Set<string>; pictures: string[] }

export const viewLink: Flow = {
  name: 'somebody without an account looks at an interface by link, on a computer and a phone, can change nothing, and is out when it gets a password or ends', records: 40,
  async run(stage) {
    const { ada, baseId } = stage.site;
    const desk = await addDemoInterface(ada, new Client(stage.site.url), stage.site);
    await ada.send('PATCH', '/settings', { viewLinks: true });
    const reach = await desk.publish('Reach', { type: 'extension', description: '', ...await extension(stage, desk.source([['Title', 'editable'], ['Status'], ['Budget']])) });
    await desk.publish('Alone', await alone(stage));
    const record = await withPicture(stage);
    const own = await stage.signIn('ada', `/i/${baseId}/${desk.interfaceId}/${desk.pages.projects}`);
    const address = await make(own, () => desk.change(desk.pages.covers, { description: 'Pictures of the projects' }));

    const before = JSON.stringify(await stage.records());
    const stranger = await open(stage, address);
    await look(stranger, record);
    await inExtension(stranger.page);
    assert.equal(JSON.stringify(await stage.records()), before, 'A stranger has changed something');
    const phone = await open(stage, `${address}/${desk.pages.projects}`, PHONE);
    await onPhone(phone.page);

    // Nobody tells a stranger about a change. The page asks when somebody looks at it again.
    await ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: record, fields: { [stage.fieldId('Title')]: 'Aardvark, changed meanwhile' } }] });
    await goTo(stranger.page, 'Projects');
    await again(stranger.page);
    await stranger.page.getByText('Aardvark, changed meanwhile').first().waitFor();
    await leftOut(stage, own, `/bases/${baseId}/interfaces/${desk.interfaceId}/pages/${desk.pages.covers}`);
    await close(stage, own, address, stranger);
    for (const { asked, page } of [stranger, phone]) {
      assert.deepEqual([...asked].filter((path) => !path.startsWith('/api/v1/view/')), [], 'The page asks for more than the link gives');
      assert.equal(await page.evaluate('document.cookie'), '', 'The page has a cookie');
    }
    assert(address.includes(`${reach}`) === false);
  },
};

/** An extension that asks for no table. Then nothing but the link says that whoever looks is nobody. */
async function alone({ site: { ada, workspaceId } }: Stage): Promise<object> {
  const files = [
    { path: 'extension.json', text: JSON.stringify({ name: 'Alone', needs: { tables: [], settings: [] } }) },
    { path: 'App.jsx', text: "import { usePerson } from '@toastable/extension';\nexport default function App() { const { id, name } = usePerson(); return <p>Alone with \"{id}\" \"{name}\"</p>; }\n" },
  ];
  const made = await ada.send<{ id: string; revision: string }>('POST', `/workspaces/${workspaceId}/extensions/file`, { format: 'toastable-extension', version: 1, name: 'Alone', description: '', files });
  await ada.send('POST', `/workspaces/${workspaceId}/extensions/${made.id}/publish`, { ifRevision: made.revision });
  return { type: 'extension', description: '', extensionId: made.id, version: 1, settings: {}, sources: [] };
}
async function extension({ site, fieldId }: Stage, source: object): Promise<object> {
  const { ada, workspaceId } = site;
  const field = (key: string, types: string[]): object => ({ key, label: key, types });
  const manifest = { name: 'Reach', needs: { tables: [{ key: 'jobs', label: 'Jobs', may: ['update'], fields: [field('title', ['text']), field('state', ['singleSelect']), field('budget', ['currency'])] }], settings: [] } };
  const files = [{ path: 'extension.json', text: JSON.stringify(manifest) }, { path: 'App.jsx', text: readProject('tools/browser/extension/stranger.jsx.txt') }];
  const made = await ada.send<{ id: string; revision: string }>('POST', `/workspaces/${workspaceId}/extensions/file`, { format: 'toastable-extension', version: 1, name: 'Reach', description: '', files });
  await ada.send('POST', `/workspaces/${workspaceId}/extensions/${made.id}/publish`, { ifRevision: made.revision });
  const id = (name: string): string => site.fields.get(name) ?? fieldId(name);
  return { extensionId: made.id, version: 1, settings: {}, sources: [{ key: 'jobs', source, fields: { title: [id('Title')], state: [id('Status')], budget: [id('Budget')] } }] };
}
/** The first project of the list, with a file. */
async function withPicture(stage: Stage): Promise<string> {
  const all = await stage.records();
  const one = all.find(({ fields }) => (fields[stage.fieldId('Status')] as { name: string } | null)?.name === 'Planned');
  assert(one, 'The demo has a planned project');
  await stage.site.ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: one.id, fields: { [stage.fieldId('Title')]: 'Aardvark on a poster' } }] });
  const page = await stage.signIn('ada', `${stage.projects}/${one.id}`);
  await panel(page).locator('input[type=file]').setInputFiles([{ name: 'cover.png', mimeType: 'image/png', buffer: PICTURE }]);
  await until(() => stage.records(), (now) => ((now.find(({ id }) => id === one.id)?.fields[stage.fieldId('Files')] ?? []) as unknown[]).length === 1, 'The file is there');
  await page.context().close();
  return one.id;
}
/** `meanwhile`: somebody publishes a page while the pages are being looked at. */
async function make(page: Page, meanwhile: () => Promise<void>): Promise<string> {
  await page.locator('#main').getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByText('At the moment a link works only on this computer').waitFor();
  await page.getByRole('button', { name: 'New link' }).click();
  const dialog = page.getByRole('dialog', { name: 'New link' });
  await dialog.getByLabel('Name', { exact: true }).fill('For Harbour & Sons');
  assert.equal(await dialog.getByText('New project').count(), 0, 'A form can\'t be looked at');
  const next = dialog.getByRole('button', { name: 'Look at it as a stranger' });
  // An extension has to be allowed on its own, because its code goes along.
  await dialog.getByRole('checkbox', { name: 'Reach', exact: true }).check();
  assert(await next.isDisabled(), 'An extension is shared without a word about its code');
  await dialog.getByRole('checkbox', { name: /^Run its extension/ }).check();
  await dialog.getByRole('checkbox', { name: 'Alone', exact: true }).check();
  await dialog.getByRole('checkbox', { name: /^Run its extension/ }).last().check();
  await next.click();
  const shown = page.getByRole('dialog', { name: 'This is what strangers will see' });
  await confirmed(page, shown.getByRole('region', { name: 'The pages as strangers see them' }).getByRole('heading', { name: 'Good to have you here' }));
  await shown.getByText('Everybody with the link can read').waitFor();
  await shown.getByText('Names or values of records from Clients, because fields here lead to them.').first().waitFor();
  await shown.getByText('The code of the extension “Reach” on “Reach”.').waitFor();
  // Ada is signed in here, and an extension still learns nothing about her.
  await goTo(page, 'Alone', shown);
  await shown.frameLocator('iframe').getByText('Alone with "" ""').waitFor();
  await meanwhile();
  await shown.getByRole('button', { name: 'Create link' }).click();
  await shown.getByText('A page has changed since you looked at it. This is how it is now.').waitFor();
  await shown.getByRole('button', { name: 'Create link' }).click();
  const ready = page.getByRole('dialog', { name: 'The link is ready' });
  const address = await ready.getByLabel('Address to look at the interface').inputValue();
  await ready.getByRole('button', { name: 'Close' }).last().click();
  await page.getByText('never opened').waitFor();
  assert.match(address, /\/v#[\w-]{30,}$/);
  return address;
}
/** The password is asked for now and then, and not each time. */
async function confirmed(page: Page, goal: ReturnType<Page['getByRole']>): Promise<void> {
  const password = page.getByRole('dialog').getByLabel('Password', { exact: true });
  await password.or(goal).first().waitFor();
  if (await goal.count() === 0) { await password.fill(ADA.password); await page.keyboard.press('Enter'); await goal.waitFor(); }
}
async function open(stage: Stage, address: string, size?: { width: number; height: number }): Promise<Watched> {
  const page = await stage.page(size);
  const secret = /#([\w-]+)/.exec(address)?.[1] ?? '';
  const watched: Watched = { page, asked: new Set(), pictures: [] };
  page.on('request', (request) => {
    const { pathname, href } = new URL(request.url());
    if (secret && (request.url().includes(secret) || (request.headers()['referer'] ?? '').includes(secret))) stage.problems.push(`The secret is in the address of ${request.resourceType()} ${pathname}`);
    if (pathname.startsWith('/api/')) watched.asked.add(pathname);
    if (pathname.startsWith('/api/v1/view/files/')) watched.pictures.push(href);
  });
  page.on('websocket', () => { watched.asked.add('a live connection'); });
  await page.goto(address);
  return watched;
}
const goTo = (page: Page, name: string, inside: Page | Locator = page): Promise<void> => inside.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name, exact: true }).click();
const again = (page: Page): Promise<unknown> => page.evaluate('document.dispatchEvent(new Event("visibilitychange"))');

async function look({ page, pictures }: Watched, record: string): Promise<void> {
  await page.getByRole('heading', { name: 'Good to have you here' }).waitFor();
  assert.equal(await page.title(), 'Welcome · Production desk');
  await goTo(page, 'Projects');
  await page.getByText('Aardvark on a poster').first().waitFor();
  for (const name of ['New record', 'Undo', 'Edit page', 'Share']) assert.equal(await page.getByRole('button', { name }).count(), 0, `A stranger has "${name}"`);
  await page.getByRole('searchbox').fill('Aardvark');
  await until(() => page.getByRole('row').count(), (count) => count === 2, 'Only the project that was searched for');
  await page.locator('#cell-0-0').click();
  await page.keyboard.press('Space');
  const beside = panel(page);
  await beside.getByRole('heading', { name: 'Aardvark on a poster' }).waitFor();
  // The page for one project belongs to the link too, so it has the fields of that one.
  await beside.getByText('Budget', { exact: true }).waitFor();
  assert.deepEqual([await beside.getByRole('textbox').count(), await beside.getByRole('tab', { name: 'History' }).count(), await beside.getByRole('tab', { name: 'Comments' }).count()], [0, 0, 0], 'A stranger can write, or reads what isn\'t on the page');
  assert(!page.url().includes(record), 'The record is in the address');
  await until(() => Promise.resolve(pictures.length), (count) => count > 0, 'The picture was asked for by its own address');
  await until(() => page.evaluate('[...document.images].some((one) => one.src.includes("/view/files/") && one.naturalWidth > 0)'), (isThere) => isThere === true, 'The picture is on the screen');
  // Large, with an address of this moment, however long the page has been open.
  await beside.getByRole('button', { name: 'Open cover.png' }).click();
  const large = page.getByRole('dialog', { name: 'cover.png' });
  await until(() => large.getByRole('img', { name: 'cover.png' }).evaluate((element) => (element as unknown as { naturalWidth: number }).naturalWidth), (width) => width === 1, 'The picture is there, large');
  await large.getByRole('button', { name: 'Close' }).click();
  await page.goBack();
  await beside.waitFor({ state: 'detached' });
  await goTo(page, 'Numbers');
  await page.getByRole('region', { name: 'Projects', exact: true }).getByText('40', { exact: true }).waitFor();
  await page.goBack();
  await page.getByRole('heading', { name: 'Projects', exact: true }).waitFor();
}
async function inExtension(page: Page): Promise<void> {
  await goTo(page, 'Reach');
  const inside = page.frameLocator('iframe');
  await inside.getByRole('heading', { name: '40 jobs' }).waitFor();
  await inside.getByText('Person: "" ""').waitFor();
  await inside.getByText('Can not rename').waitFor();
  await inside.getByRole('button', { name: 'Try' }).click();
  await inside.getByText('Changing: refused').waitFor();
  assert.equal(await panel(page).count(), 0, 'An extension opens a record for a stranger');
}
async function onPhone(page: Page): Promise<void> {
  await page.getByRole('article').filter({ hasText: 'Aardvark on a poster' }).first().click();
  await panel(page).getByRole('heading', { name: 'Aardvark on a poster' }).waitFor();
  await fits(page);
  await panel(page).getByRole('button', { name: /^Close/ }).click();
  for (const name of ['By status', 'Plan', 'Covers', 'Numbers', 'Project', 'Reach', 'Welcome']) { await goTo(page, name); await page.waitForTimeout(400); await fits(page); }
  assert.equal(await page.evaluate('[...document.querySelectorAll("nav svg")].every((icon) => icon.getBoundingClientRect().width > 10)'), true, 'The icons of the pages are squeezed');
}
/** A page that was taken back stays out, and what opens the link for longer says so. */
async function leftOut(stage: Stage, own: Page, covers: string): Promise<void> {
  const address = own.url();
  await stage.site.ada.send('DELETE', `${covers}/publish`);
  await own.goto(address.replace(/[^/]+$/, `${covers.split('/').at(-1)}?build=1`));
  await own.getByRole('button', { name: 'Publish', exact: true }).click();
  // One window says what it opens to people with an account and what it means for the link.
  const window = own.getByRole('dialog', { name: 'Publish "Covers"' });
  await window.getByText('This page is left out of its links then', { exact: false }).waitFor();
  for (const table of ['Projects', 'Clients']) await window.getByLabel(`What they see of ${table}`).selectOption({ label: 'All records' });
  await window.getByRole('button', { name: 'Publish', exact: true }).click();
  await window.waitFor({ state: 'detached' });
  await own.goto(address);
  await own.locator('#main').getByRole('button', { name: 'Share', exact: true }).click();
  await own.getByText('“Covers” isn\'t shown. It has changed, and nobody who may share it has confirmed that yet.').waitFor();
  await own.getByRole('button', { name: 'More about For Harbour & Sons' }).click();
  await own.getByRole('menuitem', { name: 'Change the end' }).click();
  const dialog = own.getByRole('dialog', { name: 'End of “For Harbour & Sons”' });
  await dialog.getByRole('checkbox').check();
  await dialog.getByText('"Covers" stays left out.').waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
}
async function close(stage: Stage, own: Page, address: string, { page, pictures }: Watched): Promise<void> {
  const more = async (name: string): Promise<void> => { await own.getByRole('button', { name: 'More about For Harbour & Sons' }).click(); await own.getByRole('menuitem', { name }).click(); };
  await more('Password');
  const dialog = own.getByRole('dialog', { name: 'Password of “For Harbour & Sons”' });
  await dialog.getByLabel('New password').fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await own.getByText('with a password', { exact: false }).waitFor();
  const closed = page.getByRole('heading', { name: 'This link isn\'t open' });
  await again(page);
  await closed.waitFor();
  assert.equal(await page.getByText('Aardvark').count(), 0, 'What was open stays on the screen');
  const enter = async (password: string): Promise<void> => { await page.getByLabel('Password').fill(password); await page.getByRole('button', { name: 'Open', exact: true }).click(); };
  await enter('not this one');
  await page.getByRole('alert').waitFor();
  // With the new password, every address of a picture from before is void.
  const before = pictures.length;
  await enter(PASSWORD);
  await page.getByText('Aardvark, changed meanwhile').first().waitFor();
  // Who knows it once doesn't have to type it again in this tab.
  await page.reload();
  await page.getByText('Aardvark, changed meanwhile').first().waitFor();

  const picture = await until(() => Promise.resolve(pictures.slice(before).at(-1)), (one) => one !== undefined, 'A picture with the new password');
  assert.equal((await fetch(picture ?? '')).status, 200);
  await own.getByRole('button', { name: 'Switch off For Harbour & Sons' }).click();
  await own.getByText('Switched off', { exact: true }).waitFor();
  await again(page);
  await closed.waitFor();
  assert.equal((await fetch(picture ?? '')).status, 404, 'A file outlives its link');
  const said = [];
  for (const at of [address, `${address.slice(0, -4)}abcd`, address.replace(/#.*/, '')]) {
    const { page: other } = await open(stage, at, PHONE);
    await other.getByRole('heading', { name: 'This link isn\'t open' }).waitFor();
    await fits(other);
    said.push(await other.locator('body').innerText());
  }
  assert.equal(new Set(said).size, 1, 'A link that is off can be told from one that never was');
}
