import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { readProject } from '../../files.ts';
import { addClientWork, EXAMPLE } from '../clientData.ts';
import { PEOPLE } from '../demoData.ts';
import { drawn, inside, isColor, isWide, viewer } from '../inFrame.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

type Work = Awaited<ReturnType<typeof addClientWork>>;
interface Tried { found: Record<string, string>; heard: object[]; reached: string }
interface Link { id: string; secret: string }
interface Seen { versions: { pageId: string; version: string }[] }
const PASSWORD = 'nine quiet lanterns';
const RED = [200, 0, 0];
/** The page asks what is new when somebody comes back to it. */
const comeBack = (page: Page): Promise<unknown> => page.evaluate('document.dispatchEvent(new Event("visibilitychange"))');
const closed = (page: Page) => page.getByRole('heading', { name: 'This link isn\'t open' });
const at = ({ site }: Stage, { secret }: Link, pageId: string): string => `${site.url}/v#${secret}/${pageId}`;

async function linkTo({ site: { ada } }: Stage, { baseId, interfaceId }: Work, pages: string[]): Promise<Link> {
  await ada.send('POST', '/session/confirm', { password: PEOPLE[0].password });
  const links = `/bases/${baseId}/interfaces/${interfaceId}/view-links`;
  // As in the window: whoever makes a link has looked at these pages, and says yes to what they saw.
  const { versions } = await ada.send<Seen>('POST', `${links}/preview`, { pages: pages.map((pageId) => ({ pageId, extension: true })) });
  return ada.send<Link>('POST', links, { name: 'For Harbour & Co', expiresAt: null, despiteRules: true, pages: versions.map((one) => ({ ...one, extension: true })) });
}
async function change({ site: { ada } }: Stage, { baseId, interfaceId }: Work, { id }: Link, changes: object): Promise<void> {
  await ada.send('POST', '/session/confirm', { password: PEOPLE[0].password });
  await ada.send('PATCH', `/bases/${baseId}/interfaces/${interfaceId}/view-links/${id}`, { ...changes, despiteRules: true });
}

/** With the rules of the guide a link shows nothing. Without them it shows everybody everything, unless the page itself is held to one client. */
async function limits(stage: Stage, work: Work, pages: Record<'all' | 'own', string>): Promise<void> {
  const link = await linkTo(stage, work, Object.values(pages));
  const page = await stage.page();
  for (const one of [pages.own, pages.all]) {
    await page.goto(at(stage, link, one));
    await page.reload();
    await inside(page).getByText('There is nothing here for you yet.').waitFor();
  }
  for (const { id } of Object.values(work.tables)) await work.rule({ type: 'everyone' }, id, 'all');
  await comeBack(page);
  await inside(page).getByLabel('Look at it for').waitFor();
  assert.deepEqual(await inside(page).getByLabel('Look at it for').locator('option').allInnerTexts(), ['Harbour & Co', 'Lantern Works'], 'What the guide warns of');
  await page.context().close();
}
/** What a stranger gets to see of the example: everything of one client, and nothing that sounds as if it could be pressed. */
async function look(page: Page, work: Work): Promise<void> {
  const frame = inside(page);
  await frame.getByRole('heading', { name: 'Hello Harbour & Co' }).waitFor();
  await frame.getByRole('heading', { name: 'Waiting for approval 2' }).waitFor();
  await frame.getByText('please write to whoever sent you this page').waitFor();
  await frame.getByText('There are no wishes yet.').waitFor();
  assert.equal(await frame.getByRole('progressbar', { name: 'Progress of Signs for the pier' }).getAttribute('aria-valuenow'), '40');
  assert.deepEqual([await frame.getByRole('button', { name: /Approve|Ask for|Decide|Send/ }).count(), await frame.getByRole('textbox').count(), await frame.locator('form, select').count(), await frame.getByRole('alert').count()], [0, 0, 0, 0], 'A stranger finds something to press or to fill in');
  assert.doesNotMatch(await frame.locator('body').innerText(), /Lantern|Lamp|catalogue|Secret|Pays late|for you|You have/, 'A stranger sees another client, or is spoken to as if they could answer');
  const pier = await drawn(frame.getByRole('button', { name: 'Open pier.png' }));
  assert(isColor(pier.color, RED), `The picture is red, not ${pier.color.join()}`);
  await frame.getByRole('button', { name: 'Open pier.png' }).click();
  await viewer(page, 'pier.png').getByRole('img', { name: 'pier.png' }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), viewer(page, 'pier.png').getByRole('link', { name: 'Download' }).click()]);
  assert.equal(download.suggestedFilename(), 'pier.png');
  assert(readFileSync(await download.path()).equals(work.bytes.red), 'What is downloaded is the file itself');
  await page.keyboard.press('ArrowRight');
  await viewer(page, 'offer.pdf').locator('canvas').first().waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await frame.getByRole('button', { name: 'Open broken.png' }).click();
  await viewer(page, 'broken.png').getByText('This picture can\'t be shown here.').waitFor();
  assert.equal(await viewer(page, 'broken.png').locator('img').count(), 0, 'A broken picture');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
}

/** The page stood open for an hour: every address that came with its lists is over. The server really refuses them, because each has a wrong proof. */
async function later(stage: Stage, work: Work, link: Link, pageId: string): Promise<void> {
  const page = await stage.page();
  const over: number[] = [];
  page.on('response', (answer) => { if (answer.url().includes('/view/files/') && answer.status() === 404) over.push(404); });
  await page.route('**/api/v1/view/records', async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, body: (await answer.text()).replaceAll(/proof=[\w-]{43}/g, `proof=${'A'.repeat(43)}`) });
  });
  await page.goto(at(stage, link, pageId));
  const tile = (name: string) => inside(page).getByRole('button', { name: `Open ${name}` });
  assert(isColor((await drawn(tile('pier.png'))).color, RED), 'The preview came with a new address');
  await drawn(tile('offer.pdf'));
  assert(over.length >= 2, 'The old addresses were tried and refused');
  const before = over.length;
  await tile('pier.png').click();
  const picture = viewer(page, 'pier.png').getByRole('img', { name: 'pier.png' });
  await until(() => picture.evaluate((element) => (element as unknown as { naturalWidth: number }).naturalWidth), (width) => width === 1600, 'The viewer shows the picture');
  const [download] = await Promise.all([page.waitForEvent('download'), viewer(page, 'pier.png').getByRole('link', { name: 'Download' }).click()]);
  assert(readFileSync(await download.path()).equals(work.bytes.red));
  assert.equal(over.length, before, 'The viewer does not even try an old address');

  // The file is taken out while somebody looks at the one before it.
  const files = work.at(work.tables.projects.id)('Files');
  const { pier, offer, logo, huge } = work.files;
  const put = (all: { id: string }[]): Promise<unknown> => stage.site.ada.send('PATCH', `/bases/${work.baseId}/tables/${work.tables.projects.id}/records`, { records: [{ id: work.records.signs, fields: { [files]: all.map(({ id }) => id) } }] });
  await put([pier, logo, huge]);
  await page.keyboard.press('ArrowRight');
  await viewer(page, 'offer.pdf').getByText('This file can\'t be opened any more.').waitFor();
  await viewer(page, 'offer.pdf').getByRole('link', { name: 'Download' }).click();
  await viewer(page, 'offer.pdf').getByText('This file can\'t be opened any more.').nth(1).waitFor();
  await put([pier, offer, logo, huge]);

  // A viewer that is still open when the link ends goes with it, at the next thing that somebody does there.
  await page.keyboard.press('ArrowLeft');
  await picture.waitFor();
  await change(stage, work, link, { isOn: false });
  await page.keyboard.press('ArrowRight');
  await closed(page).waitFor();
  assert.deepEqual([await page.getByRole('dialog').count(), await page.locator('iframe').count()], [0, 0], 'Something of the page stays');
  await change(stage, work, link, { isOn: true });
  await page.context().close();
}

/** Code that wants the files of the other client, in the browser of somebody nobody knows. */
async function hostile(stage: Stage, work: Work, others: string[]): Promise<void> {
  const { records, files: stored, tables } = work;
  const file = (table: string, record: string, of: { id: string }, field = 'files'): object => ({ table, record, field, file: of.id });
  const ways = {
    own: file('projects', records.signs, stored.pier), otherClient: file('projects', records.lamps, stored.lamp), otherReview: file('reviews', records.cover, stored.cover), inOwnRecord: file('projects', records.signs, stored.lamp),
    inOtherTable: file('projects', records.poster, stored.poster), byOtherField: file('projects', records.signs, stored.pier, 'news'), byFieldId: file('projects', records.signs, stored.pier, work.at(tables.projects.id)('Files')), byTableId: file(tables.projects.id, records.signs, stored.pier),
    approve: { kind: 'update', table: 'reviews', records: [{ id: records.poster, fields: { comment: 'By a stranger' } }] }, wish: { kind: 'create', table: 'wishes', records: [{ title: 'By a stranger', client: [records.harbour] }] },
  };
  const manifest = JSON.parse(readProject('packages/extension-kit/examples/client-dashboard/extension.json')) as { needs: { settings: object[] } };
  manifest.needs.settings = [{ key: 'known', label: 'What it knows', type: 'text', default: JSON.stringify({ ways, address: `${stage.site.url}/api/v1/view/page` }) }];
  const pageId = await work.page('Files', [{ path: 'extension.json', text: JSON.stringify(manifest) }, { path: 'App.jsx', text: readProject('tools/browser/extension/files.jsx.txt') }], { id: records.harbour, name: 'Harbour & Co' });
  const link = await linkTo(stage, work, [pageId]);
  const page = await stage.page();
  const seen: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/view/files/')) seen.push(request.url()); });
  await page.goto(at(stage, link, pageId));
  const frame = inside(page);
  const ready = (): Promise<void> => frame.getByRole('heading', { name: '1 projects' }).waitFor();
  const tryAll = (): Promise<void> => frame.getByRole('button', { name: 'Try everything' }).click();
  const tried = async (): Promise<Tried> => { await tryAll(); return JSON.parse(await until(() => frame.getByLabel('Said').innerText(), (now) => now.startsWith('{'), 'It has tried everything')) as Tried; };
  await ready();
  const first = await tried();
  assert.deepEqual(first.found, { own: 'image/webp 640x320 RIFF', ...Object.fromEntries(Object.keys(ways).filter((way) => way !== 'own').map((way) => [way, 'refused'])) });
  assert.equal(first.reached, 'closed');
  assert.doesNotMatch(JSON.stringify(first.heard), /\/api\/|proof=|page=|Lamp|Lantern|lamp\.png|cover\.png|Secret margin|Pays late/, 'No address, and nothing of the other client');
  assert(!JSON.stringify(first.heard).includes(link.secret), 'It learns the secret of the link');
  assert.deepEqual([seen.length, seen[0]?.includes(stored.pier.id)], [1, true], 'For all the others nobody even asked the server');

  // The same past the app, with everything that the browser of a stranger has.
  const status = (url: string): Promise<number> => page.evaluate(`fetch(${JSON.stringify(url)}).then((answer) => answer.status)`);
  const good = seen[0] ?? '';
  assert.equal(await status(good), 200);
  for (const [what, from, to] of [['another file', stored.pier.id, stored.lamp.id], ['another record', records.signs, records.lamps], ['another field', work.at(tables.projects.id)('Files'), work.at(tables.reviews.id)('Files')], ['another place', 'item=1', 'item=2'], ['another page', pageId, others[0] ?? '']] as const) {
    assert(good.includes(from) && to !== '', what);
    assert.equal(await status(good.replace(from, to)), 404, `The address of ${what} opens`);
  }
  assert.equal(await status(`/api/v1/bases/${work.baseId}/tables/${tables.projects.id}/records/${records.signs}/fields/${work.at(tables.projects.id)('Files')}/attachments/${stored.pier.id}`), 401, 'Without the link there is nothing');

  // It gets a password, and nobody has told the page yet. What the code asks for next is refused, and the page closes over it.
  await change(stage, work, link, { password: PASSWORD });
  assert.equal(await status(good), 404, 'An address outlives the password');
  await tryAll();
  await closed(page).waitFor();
  assert.equal(await page.locator('iframe').count(), 0, 'The code goes on behind a closed link');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await ready();
  assert.equal((await tried()).found['own'], 'image/webp 640x320 RIFF', 'With the password it is as before');
  const latest = seen.at(-1) ?? '';
  assert.equal(await status(good), 404, 'The old address stays void');
  assert.equal(await status(latest), 200);
  await change(stage, work, link, { isOn: false });
  assert.equal(await status(latest), 404, 'An address outlives the link');
  await tryAll();
  await closed(page).waitFor();
  assert.equal(await page.locator('iframe').count(), 0);
  // The browser itself says that it stopped what the code tried with an address. Everything else that it says is a problem.
  const stopped = stage.problems.filter((one) => one.includes('/api/v1/view/page') && /connect-src 'none'|violates the document's Content Security Policy/.test(one));
  assert(stopped.length > 0, 'The policy of the frame stopped it');
  stage.problems.splice(0, stage.problems.length, ...stage.problems.filter((one) => !stopped.includes(one)));
}

export const clientLink: Flow = {
  name: 'the dashboard for clients by link: only what the page is held to, only for looking, also on a phone and after an hour, and code that wants more, also once the link has ended', records: 1,
  async run(stage) {
    const work = await addClientWork(stage.site);
    await stage.site.ada.send('PATCH', '/settings', { viewLinks: true });
    const own = await work.page('Harbour & Co', EXAMPLE, { id: work.records.harbour, name: 'Harbour & Co' });
    await limits(stage, work, { all: work.dashboard, own });
    const tables = [work.tables.reviews.id, work.tables.wishes.id];
    const before = JSON.stringify(await Promise.all(tables.map(work.read)));

    const link = await linkTo(stage, work, [own]);
    const page = await stage.page();
    await page.goto(at(stage, link, own));
    await look(page, work);
    const phone = await stage.page({ width: 360, height: 740 }, { colorScheme: 'dark' });
    await phone.goto(at(stage, link, own));
    await look(phone, work);
    await fits(phone);
    assert(!await isWide(phone), 'The dashboard is wider than the phone');
    await later(stage, work, link, own);
    await hostile(stage, work, [work.dashboard]);
    assert.equal(JSON.stringify(await Promise.all(tables.map(work.read))), before, 'A stranger has changed something');
  },
};
