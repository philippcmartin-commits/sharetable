import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Locator, Page } from 'playwright-core';
import { readProject } from '../../files.ts';
import { addClientWork, IN_THE_PICTURE, MIA, NOA } from '../clientData.ts';
import { drawn, inside, isColor, isWide, viewer } from '../inFrame.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

type Work = Awaited<ReturnType<typeof addClientWork>>;
type Person = typeof MIA | typeof NOA;
interface Tried { found: Record<string, string>; heard: object[]; pictures: string; reached: string }

/** Somebody from outside, who has an account and one interface. */
async function comeIn(stage: Stage, { email, password }: Person, path: string, size?: { width: number; height: number }): Promise<Page> {
  const page = await stage.page(size);
  await page.goto(stage.site.url);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // It is the only interface they have, so it opens by itself.
  await page.waitForURL('**/i/**');
  await page.goto(`${stage.site.url}${path}`);
  return page;
}
/** Previews, the viewer of the app, and the way back. */
async function files(page: Page, work: Work): Promise<void> {
  const frame = inside(page);
  const tile = (name: string): Locator => frame.getByRole('button', { name: `Open ${name}` });
  const pier = await drawn(tile('pier.png'));
  assert.deepEqual([pier.from, pier.width, pier.height], ['blob', 640, 320]);
  assert(isColor(pier.color, [200, 0, 0]), `The picture is red, not ${pier.color.join()}`);
  const offer = await drawn(tile('offer.pdf'));
  assert(offer.height === 640 && isColor(offer.color, [0, 153, 0]), `The first page is green, not ${offer.color.join()}`);
  await tile('logo.svg').getByText('SVG', { exact: true }).waitFor();
  assert.equal(await tile('logo.svg').locator('img, svg').count(), 0, 'A drawing with a script has no preview');

  // By keyboard, in the window of the app, and back to where somebody was.
  await tile('pier.png').focus();
  await page.keyboard.press('Enter');
  await viewer(page, 'pier.png').getByRole('img', { name: 'pier.png' }).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), viewer(page, 'pier.png').getByRole('link', { name: 'Download' }).click()]);
  assert.equal(download.suggestedFilename(), 'pier.png');
  assert(readFileSync(await download.path()).equals(work.bytes.red), 'What is downloaded is the file itself');
  await page.keyboard.press('ArrowRight');
  await viewer(page, 'offer.pdf').locator('canvas').first().waitFor();
  await page.keyboard.press('ArrowRight');
  await viewer(page, 'logo.svg').getByText('This type of file can\'t be shown here').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await until(() => tile('pier.png').evaluate((element) => element === (element as unknown as { ownerDocument: { activeElement: unknown } }).ownerDocument.activeElement), (now) => now, 'The focus is back on the file');
  assert.equal(await page.evaluate('document.activeElement.tagName'), 'IFRAME', 'And the frame has it');
}

/** Approve, ask for changes, wish for something: by the person, and as the table has it afterwards. */
async function answers(page: Page, work: Work): Promise<void> {
  const frame = inside(page);
  const { reviews, wishes } = work.tables;
  const [ofReview, ofWish] = [work.at(reviews.id), work.at(wishes.id)];
  const review = async (id: string) => (await work.read(reviews.id)).find((one) => one.id === id)?.fields ?? {};
  await frame.getByRole('button', { name: 'Approve Poster for summer' }).focus();
  await page.keyboard.press('Enter');
  await frame.getByRole('status').filter({ hasText: '“Poster for summer” is approved.' }).waitFor();
  await until(() => review(work.records.poster), (now) => (now[ofReview('Decision')] as { name?: string } | null)?.name === 'Approved', 'The poster is approved');
  assert.match(await frame.locator(':focus').innerText(), /^Waiting for you/, 'The focus did not get lost with the button');

  await frame.getByRole('button', { name: 'Ask for changes to Letterhead' }).click();
  assert(await frame.getByRole('button', { name: 'Send' }).first().isDisabled(), 'It wants to know what');
  await page.keyboard.type('A larger logo, please');
  await frame.getByRole('listitem').filter({ hasText: 'Letterhead' }).getByRole('button', { name: 'Send' }).click();
  await frame.getByText('Nothing is waiting for you.').waitFor();
  const letter = await until(() => review(work.records.letter), (now) => (now[ofReview('Decision')] as { name?: string } | null)?.name === 'Changes wanted', 'Changes are wanted');
  assert.equal(letter[ofReview('Comment')], 'A larger logo, please');
  await frame.getByRole('button', { name: 'Decide again about Letterhead' }).click();
  await frame.getByRole('button', { name: 'Approve Letterhead' }).waitFor();

  await frame.getByLabel('What would you like?').fill('A map of the pier');
  await frame.getByLabel('More about it').fill('For the entrance');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await frame.getByText('Thank you, we have your wish.').waitFor();
  await frame.getByRole('listitem').filter({ hasText: 'A map of the pier' }).waitFor();
  const [wish] = await work.read(wishes.id);
  assert.deepEqual([wish?.fields[ofWish('Title')], wish?.fields[ofWish('Details')]], ['A map of the pier', 'For the entrance']);
  assert.match(JSON.stringify(wish?.fields[ofWish('Client')]), new RegExp(work.records.harbour), 'The wish is that of the client');
}

/** Code that wants the files of the other client. It has every ID, as if somebody had told it. */
async function hostile(stage: Stage, work: Work): Promise<void> {
  const { records, files: stored, tables } = work;
  const door = (page: string, item: number): string => `?page=${page}&item=${item}`;
  const file = (table: string, record: string, of: { id: string }, field = 'files'): object => ({ table, record, field, file: of.id });
  const ways = {
    own: file('projects', records.signs, stored.pier), page: file('projects', records.signs, stored.offer), drawing: file('projects', records.signs, stored.logo), huge: file('projects', records.signs, stored.huge),
    text: file('reviews', records.letter, stored.notes), website: file('reviews', records.letter, stored.website), broken: file('reviews', records.letter, stored.broken), brokenPage: file('reviews', records.letter, stored.brokenPage),
    otherClient: file('projects', records.lamps, stored.lamp), otherReview: file('reviews', records.cover, stored.cover), inOwnRecord: file('projects', records.signs, stored.lamp), inOtherTable: file('projects', records.poster, stored.poster),
    byOtherField: file('projects', records.signs, stored.pier, 'news'), byFieldId: file('projects', records.signs, stored.pier, work.at(tables.projects.id)('Files')), byTableId: file(tables.projects.id, records.signs, stored.pier),
  };
  const address = (tableId: string, record: string, of: { id: string }): string => `/api/v1/bases/${work.baseId}/tables/${tableId}/records/${record}/fields/${work.at(tableId)('Files')}/attachments/${of.id}`;
  const known = JSON.stringify({ ways, address: `${stage.site.url}${address(tables.projects.id, records.signs, stored.pier)}` });
  const manifest = JSON.parse(readProject('packages/extension-kit/examples/client-dashboard/extension.json')) as { needs: { settings: object[] } };
  manifest.needs.settings = [{ key: 'known', label: 'What it knows', type: 'text', default: known }];
  const pageId = await work.page('Files', [{ path: 'extension.json', text: JSON.stringify(manifest) }, { path: 'App.jsx', text: readProject('tools/browser/extension/files.jsx.txt') }]);
  const page = await comeIn(stage, MIA, `/i/${work.baseId}/${work.interfaceId}/${pageId}`);
  const frame = inside(page);
  await frame.getByRole('heading', { name: '1 projects' }).waitFor();
  const tryAll = async (): Promise<Tried> => {
    await frame.getByRole('button', { name: 'Try everything' }).click();
    return JSON.parse(await until(() => frame.getByLabel('Said').innerText(), (now) => now.startsWith('{'), 'It has tried everything')) as Tried;
  };
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/attachments/')) asked.push(request.url()); });
  const first = await tryAll();
  const refused = Object.fromEntries(['otherClient', 'otherReview', 'inOwnRecord', 'inOtherTable', 'byOtherField', 'byFieldId', 'byTableId'].map((way) => [way, 'refused']));
  assert.deepEqual(first.found, { own: 'image/webp 640x320 RIFF', page: 'image/webp 480x640 RIFF', drawing: 'no picture', huge: 'no picture', text: 'image/webp 453x640 RIFF', website: 'no picture', broken: 'no picture', brokenPage: 'no picture', ...refused });
  assert.equal(first.reached, 'closed', 'An address is of no use to it');
  assert.doesNotMatch(JSON.stringify(first.heard), /\/api\/|attachments|page=|Lamp|Lantern|lamp\.png|cover\.png|Secret margin|Pays late/, 'No address, and nothing of the other client');
  assert(work.bytes.red.includes(IN_THE_PICTURE) && !first.pictures.includes(IN_THE_PICTURE), 'Only the pixels go in, not what a camera wrote beside them');
  assert.deepEqual(asked.map((url) => url.split('?')[0]?.split('/').at(-1)), [stored.pier, stored.offer, stored.huge, stored.notes, stored.broken, stored.brokenPage].map(({ id }) => id), 'For all the others nobody even asked the server');

  // The same past the app, with everything that a browser of theirs has.
  const status = (path: string): Promise<number> => page.evaluate(`fetch(${JSON.stringify(path)}).then((answer) => answer.status)`);
  assert.equal(await status(`${address(tables.projects.id, records.signs, stored.pier)}${door(pageId, 1)}`), 200);
  for (const [what, path] of [
    ['of the other client', `${address(tables.projects.id, records.lamps, stored.lamp)}${door(pageId, 1)}`], ['by another record', `${address(tables.projects.id, records.signs, stored.lamp)}${door(pageId, 1)}`],
    ['by another place', `${address(tables.projects.id, records.signs, stored.pier)}${door(pageId, 2)}`], ['past the page', address(tables.projects.id, records.signs, stored.pier)],
  ] as const) assert([403, 404].includes(await status(path)), `A file ${what} is refused`);

  // The project goes to the other client while it is open. Its files are gone at once.
  await stage.site.ada.send('PATCH', `/bases/${work.baseId}/tables/${tables.projects.id}/records`, { records: [{ id: records.signs, fields: { [work.at(tables.projects.id)('Client')]: [records.lantern] } }] });
  await frame.getByRole('heading', { name: '0 projects' }).waitFor();
  assert.equal((await tryAll()).found['own'], 'refused', 'A record that is gone takes its files along');
  await stage.site.ada.send('PATCH', `/bases/${work.baseId}/tables/${tables.projects.id}/records`, { records: [{ id: records.signs, fields: { [work.at(tables.projects.id)('Client')]: [records.harbour] } }] });
  await frame.getByRole('heading', { name: '1 projects' }).waitFor();
  for (const name of ['Thousands', 'Open many']) {
    await frame.getByRole('button', { name }).click();
    await page.getByText('This extension asked for too much at once, so it was ended.').waitFor();
    assert.equal(await page.locator('iframe').count(), 0);
    if (await page.getByRole('dialog').count() > 0) await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Start again' }).click();
    await frame.getByRole('heading', { name: '1 projects' }).waitFor();
  }
  assert.equal(await page.evaluate('globalThis.hacked'), undefined);
  // The browser itself says that it stopped what the code tried with an address. Everything else that it says is a problem.
  const stopped = stage.problems.filter((one) => one.includes('/attachments/') && /connect-src 'none'|violates the document's Content Security Policy/.test(one));
  assert(stopped.length > 0, 'The policy of the frame stopped it');
  stage.problems.splice(0, stage.problems.length, ...stage.problems.filter((one) => !stopped.includes(one)));
}

/** Whoever writes one begins with it in the editor, where it has no mistakes and waits for tables. */
async function begin(page: Page, site: Stage['site']): Promise<void> {
  await page.goto(`${site.url}/`);
  await page.getByRole('button', { name: 'More about Studio North' }).click();
  await page.getByRole('menuitem', { name: 'Extensions' }).click();
  await page.getByRole('button', { name: 'New extension' }).click();
  await page.getByRole('radio', { name: /^Example: Client dashboard/ }).check({ force: true });
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
  await until(() => page.getByRole('region', { name: 'Console' }).getByRole('status').innerText(), (now) => now === 'No problems found.', 'The example has no mistakes');
  await page.getByText('Reviews.tsx', { exact: true }).first().waitFor();
}

export const clientDashboard: Flow = {
  name: 'a dashboard for clients: two of them, who see their own projects and files only, look, approve, ask for changes and wish, also on a phone, and code that wants the files of the other', records: 1,
  async run(stage) {
    const work = await addClientWork(stage.site);
    const at = `/i/${work.baseId}/${work.interfaceId}/${work.dashboard}`;
    const mia = await comeIn(stage, MIA, at);
    const frame = inside(mia);
    await frame.getByRole('heading', { name: 'Hello Harbour & Co' }).waitFor();
    const progress = frame.getByRole('progressbar', { name: 'Progress of Signs for the pier' });
    assert.equal(await progress.getAttribute('aria-valuenow'), '40');
    await frame.getByText('The first drafts are here.').waitFor();
    assert.doesNotMatch(await frame.locator('body').innerText(), /Lantern|Lamp|catalogue|Secret|Pays late/, 'Mia sees nothing of the other client, and nothing that is not on the page');
    assert.equal(await frame.getByLabel('Look at it for').count(), 0);
    await files(mia, work);

    const noa = await comeIn(stage, NOA, at, { width: 360, height: 740 });
    await inside(noa).getByRole('heading', { name: 'Hello Lantern Works' }).waitFor();
    assert(isColor((await drawn(inside(noa).getByRole('button', { name: 'Open lamp.png' }))).color, [0, 0, 200]));
    assert.doesNotMatch(await inside(noa).locator('body').innerText(), /Harbour|pier|Poster|Letterhead/, 'Noa sees nothing of the other client');
    await noa.emulateMedia({ colorScheme: 'dark' });
    await fits(noa);
    assert(!await isWide(noa), 'The dashboard is wider than the phone');
    await inside(noa).getByRole('button', { name: 'Open cover.png' }).click();
    await viewer(noa, 'cover.png').getByRole('button', { name: 'Close' }).click();

    await answers(mia, work);
    assert.doesNotMatch(await inside(noa).locator('body').innerText(), /map of the pier/, 'A wish of Mia is not told to Noa');
    // Whoever has made it sees every client, and chooses one.
    const ada = await stage.signIn('ada', at);
    await inside(ada).getByLabel('Look at it for').selectOption({ label: 'Lantern Works' });
    await inside(ada).getByRole('heading', { name: 'Lamp catalogue' }).waitFor();
    assert.equal(await inside(ada).getByRole('heading', { name: 'Signs for the pier' }).count(), 0);
    await hostile(stage, work);
    await begin(ada, stage.site);
  },
};
