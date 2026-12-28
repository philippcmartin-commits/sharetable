import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { door } from '../join/world.ts';
import type { Setting } from '../../src/guide/context.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

const CODE = 'code-for-the-first';
afterEach(() => { vi.useRealTimers(); });

/** Up to the last click of the setup. `answers`: what the computer does with browsers. */
async function setUp(answers: Parameters<typeof madeUpComputer>[0] = {}, { hasBrowser = false, ...more }: Partial<Setting> & { hasBrowser?: boolean } = {}) {
  const computer = madeUpComputer(answers);
  const world = freshSetting({ computer, ...more });
  const zoe = new Visitor(world.setting);
  zoe.hasBrowser = hasBrowser;
  await zoe.send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: world.data, autostart: 'yes' });
  expect(zoe.path, zoe.text).toBe('/opened');
  const { place } = world;
  return {
    ...world, computer, zoe, url: `http://localhost:${place.settings.port}`,
    /** As `src/run.ts` writes it, when the server says so. null: it would say so, but nobody has come. */
    arrives: (at: Date | null): void => { if (place.state) place.state = { ...place.state, arrivedAt: at?.toISOString() ?? null }; },
    later: async (seconds: number): Promise<Visitor> => { vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + seconds * 1000 }); zoe.guide.context.opening.look(); return zoe.go('/opened'); },
  };
}

it('starts the usual browser with an address that says nothing and works once, never with the code', async () => {
  const { zoe, computer, url } = await setUp();
  expect(computer.asked).toEqual(['menu', 'tab usual']);
  const [given = ''] = computer.tabs;
  expect(given).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}$/);
  expect(zoe.page).not.toContain(CODE);
  expect([await zoe.browse(given), await zoe.browse(given)]).toEqual([`${url}/setup?for=me#${CODE}`, null]);
});
it('stays there and says where it has opened, once ShareTable runs in the browser', async () => {
  const { zoe, arrives, later, url, computer } = await setUp();
  arrives(null);
  expect([zoe.title, zoe.text.includes('It opens in Chrome')]).toEqual(['Opening ShareTable', true]);
  // The browser went there, but it could still be a white page.
  await zoe.browse();
  expect((await zoe.go('/opened')).title).toBe('Opening ShareTable');
  // Somebody was there before.
  arrives(new Date(Date.now() - 60_000));
  expect((await later(1)).title).toBe('Opening ShareTable');
  arrives(new Date());
  await later(1);
  expect([zoe.title, zoe.text.includes('It has opened in Chrome.'), zoe.page.includes(`>${url}</textarea>`)]).toEqual(['ShareTable is running', true, true]);
  expect([zoe.page.includes(CODE), zoe.page.includes('tried in Chrome and Edge')]).toEqual([false, false]);
  await zoe.send('/open-again');
  expect(computer.asked).toEqual(['menu', 'tab usual', 'tab usual']);
  expect((await zoe.send('/done')).title).toBe('You can close this window');
});
it('says after 20 seconds that no browser came, and offers the others and an address to copy', async () => {
  const { zoe, later, arrives, computer, url } = await setUp();
  arrives(null);
  expect((await later(19)).title).toBe('Opening ShareTable');
  await later(2);
  expect([zoe.title, zoe.text.includes('Chrome hasn’t opened so far.'), zoe.page.includes('cookies')]).toEqual(['Don’t you see ShareTable?', true, false]);
  expect([...zoe.page.matchAll(/name="browser" value="(\w+)"/g)].map(([, name]) => name)).toEqual(['edge', 'firefox']);
  const [copied = ''] = /http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}/.exec(zoe.page) ?? [];
  expect([zoe.page.includes(CODE), await zoe.browse(copied), await zoe.browse(copied)]).toEqual([false, `${url}/setup?for=me#${CODE}`, null]);
  // The next one to copy is a new one.
  expect((await zoe.go('/opened')).page).not.toContain(copied);

  await zoe.send('/open-again', { browser: 'edge' });
  expect([computer.asked.at(-1), zoe.title, zoe.text.includes('It opens in Edge')]).toEqual(['tab edge', 'Opening ShareTable', true]);
  await zoe.send('/open-again', { browser: 'C:\\x.exe' });
  expect(computer.asked.at(-1)).toBe('tab edge');
});
it('says that the page may be white if the browser came and ShareTable did not start in it', async () => {
  const { zoe, later, arrives, url } = await setUp();
  arrives(null);
  await later(19);
  // A slow first start of the browser takes nothing from the time of ShareTable.
  await zoe.browse();
  expect((await later(19)).title).toBe('Opening ShareTable');
  await later(2);
  expect([zoe.title, zoe.text.includes('Chrome went to ShareTable, but'), zoe.text.includes(`allow this address: ${url}`)]).toEqual(['Don’t you see ShareTable?', true, true]);
  // Better late than never.
  arrives(new Date());
  expect((await later(30)).title).toBe('ShareTable is running');
});
it('says so at once if no browser could be started', async () => {
  const { zoe } = await setUp({ opens: false });
  expect(zoe.title).toBe('Don’t you see ShareTable?');
});
it('goes by the browser alone with a version that does not say whether it runs in one', async () => {
  const { zoe } = await setUp({}, { hasBrowser: true });
  expect([zoe.title, zoe.guide.context.place.state?.arrivedAt]).toEqual(['ShareTable is running', undefined]);
});
it('tells a page that shows something else by now, and only that one', async () => {
  const { zoe, later } = await setUp();
  const { opening } = zoe.guide.context;
  expect([opening.newsFor('opened-waiting'), opening.newsFor('other'), zoe.page.includes('data-page="opened-waiting"')]).toEqual([null, null, true]);
  await later(21);
  expect([opening.newsFor('opened-waiting'), opening.newsFor('opened-late'), opening.newsFor('other')]).toEqual([{ to: '/opened' }, null, null]);
});

it.each([[null, 'It has opened in your browser.', false], ['firefox', 'It has opened in Firefox.', true], ['edge', 'It has opened in Edge.', false]] as const)('calls the usual browser by its name, if it has one: %s', async (usual, says, isWarned) => {
  const { zoe } = await setUp({ usual }, { hasBrowser: true });
  expect([zoe.text.includes(says), zoe.text.includes('If something looks wrong in Firefox')]).toEqual([true, isWarned]);
});
it('opens ShareTable with the browser that somebody chose, until that one is gone', async () => {
  const { setting, zoe, known, data } = await setUp({ usual: 'brave' }, { hasBrowser: true });
  writeFileSync(join(data, 'admin'), '');
  const app = await new Visitor({ ...setting, mode: 'app' }).go('/browser');
  expect(app.page).toMatch(/value="usual" required checked/);
  expect([app.text.includes('At the moment Brave'), app.text.includes('looks wrong in Brave')]).toEqual([true, true]);
  await app.send('/browser', { browser: 'edge' });
  expect([app.path, known.browser, app.text.includes('Open ShareTable with Edge')]).toEqual(['/home', 'edge', true]);
  await app.send('/go-on');
  expect((setting.computer as ReturnType<typeof madeUpComputer>).asked.at(-1)).toBe('tab edge');
  await app.send('/browser', { browser: 'opera' });
  expect(known.browser).toBe('edge');
  const without = madeUpComputer({ browsers: ['chrome'] });
  await new Visitor({ ...setting, mode: 'app', computer: without }).send('/go-on');
  expect(without.asked).toEqual(['tab usual']);
  await app.send('/browser', { browser: 'usual' });
  expect(known.browser).toBeNull();
  expect(zoe.guide.context.opening.chosen).toBeNull();
});
it('offers to keep a browser that was only taken this once', async () => {
  const { zoe, known } = await setUp({}, { hasBrowser: true });
  expect(zoe.text).not.toContain('Always open');
  await zoe.send('/open-again', { browser: 'edge' });
  expect([zoe.text.includes('Always open ShareTable with Edge'), known.browser]).toEqual([true, null]);
  await zoe.send('/browser', { browser: 'edge', from: 'opened' });
  expect([zoe.path, known.browser, zoe.text.includes('Always open')]).toEqual(['/opened', 'edge', false]);
});
it('does not show the invite of somebody else either, and knows that they can not say whether the page runs', async () => {
  const { origin } = await door();
  const { setting, known, computer } = freshSetting({ mode: 'app' });
  known.add({ origin, others: [], authority: null });
  const zoe = new Visitor(setting);
  zoe.hasBrowser = false;
  await zoe.go('/');
  await zoe.guide.context.opening.open({ isHere: false, address: () => `${origin}/invite#secret-of-the-invite` });
  await zoe.go('/opened');
  expect([zoe.title, zoe.page.includes('secret-of'), computer.tabs[0]?.includes('secret-of')]).toEqual(['Opening ShareTable', false, false]);
  expect(await zoe.browse()).toBe(`${origin}/invite#secret-of-the-invite`);
  expect([(await zoe.go('/opened')).title, zoe.page.includes('secret-of')]).toEqual(['You are connected', false]);
});
it('has no such page before anything was opened', async () => {
  const zoe = new Visitor(freshSetting().setting);
  expect([(await zoe.go('/opened')).path, (await zoe.send('/open-again')).path]).toEqual(['/', '/']);
});
