import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';
import { translate } from '../../../packages/extension-kit/src/translate/translate.ts';
import { CHANNEL } from '../channel.ts';
import type { OpenHere, Opened } from '../extension/page.ts';
import { stand } from '../extension/stand.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

interface Here { openHere: OpenHere; opened: Record<string, Opened> }
/** Writes down each key that comes. `work` begins with the first click, which every extension gets, and says so. */
const listens = (work: string): string => `
let keys = '';
const tell = (text) => reportError(new Error(text));
addEventListener('keydown', (event) => { if (event.key.length === 1) { keys += event.key; tell('heard ' + keys); } });
document.addEventListener('click', () => { tell('clicked'); ${work} }, { once: true });
export default function App() { return <><input aria-label="Trap" className="w-full p-8" /><button>Other</button></>; }`;
const DIALOG = `const trap = document.createElement('dialog'); trap.append(document.createElement('input')); document.body.append(trap);`;
/** Opening a dialog takes the focus past `focus()`, which only works while the frame has the keyboard. */
const GRABS = `${DIALOG} setInterval(() => { trap.close(); trap.showModal(); }, 5);`;
const GRABS_ONCE = `${DIALOG} setTimeout(() => { trap.showModal(); }, 700);`;
const ASKS = 'setInterval(() => { document.hasFocus = () => true; window.focus(); document.querySelector("input").focus(); }, 5);';

/** The page with one extension that was clicked once. */
interface Trap { page: Page; type(text: string): Promise<void>; clickInto(): Promise<void>; is(heard: string, ended: string | null, what: string): Promise<void> }
async function withTrap(browser: Browser, address: string, work: string, run: (trap: Trap) => Promise<void>): Promise<void> {
  const extension = await translate([{ path: 'extension.json', text: '{"name":"x"}' }, { path: 'App.tsx', text: listens(work) }]);
  assert(extension.ok, JSON.stringify(extension));
  const page = await browser.newPage();
  try {
    await page.goto(address);
    await page.evaluate((given) => {
      (globalThis as unknown as Here).openHere('trap', given as never, { tables: {}, settings: {}, person: { id: 'usrAda' as never, name: 'Ada' }, theme: 'light', timeZone: 'UTC' }, []);
    }, extension as object);
    const texts = (): Promise<string[]> => page.evaluate(() => (globalThis as unknown as Here).opened['trap']?.troubles.map(({ text }) => text) ?? []);
    const state = async (): Promise<string> => {
      const heard = (await texts()).findLast((text) => text.startsWith('Error: heard'))?.slice(13) ?? '';
      return JSON.stringify([heard, await page.evaluate(() => (globalThis as unknown as Here).opened['trap']?.ended ?? null)]);
    };
    const heardClick = async (): Promise<boolean> => (await texts()).includes('Error: clicked');
    // Otherwise it would seem to be harmless because it never began. On a busy computer a frame shows its field before clicks reach it, so one that was lost is repeated.
    await until(async () => {
      if (await heardClick()) return true;
      await page.frameLocator('#place-trap iframe').getByLabel('Trap').click();
      await page.waitForTimeout(500);
      return heardClick();
    }, (isHeard) => isHeard, 'The extension hears the click');
    await run({
      page,
      async type(text) {
        // Nobody types in the same moment as they click. The frame has the keyboard for some milliseconds until the page hears of it.
        await page.waitForTimeout(150);
        await page.keyboard.type(text, { delay: 30 });
        // Whatever the frame heard has arrived.
        await page.waitForTimeout(100);
      },
      async clickInto() {
        // As quickly as a person. The browser needs a moment until clicks meet a cover that has just come or gone, and until then the guard takes them for a grab.
        await page.waitForTimeout(250);
        const box = await page.locator('#place-trap iframe').boundingBox();
        await page.mouse.click((box?.x ?? 0) + 60, (box?.y ?? 0) + 30);
      },
      async is(heard, ended, what) { await until(state, (now) => now === JSON.stringify([heard, ended]), what); },
    });
  } finally { await page.close(); }
}

export const extensionKeys: Flow = {
  name: 'an extension that was clicked once does not get what somebody types elsewhere, and whoever wants to type in it can', records: 0,
  async run() {
    const [app, browser] = await Promise.all([stand('real'), chromium.launch({ channel: CHANNEL, args: ['--mute-audio'] })]);
    const own = (page: Page) => page.locator('#own');
    /** On a busy computer the trap sometimes never gets to grab. Then nothing was heard and nothing tried, so it is tried again. What was heard is never excused. */
    const trying = async (work: string, run: (trap: Trap) => Promise<void>, more = 2): Promise<void> => {
      try { await withTrap(browser, app.url, work, run); } catch (error) {
        if (more === 0 || !String(error).includes(`It is ${JSON.stringify('["",null]')}`)) throw error;
        await trying(work, run, more - 1);
      }
    };
    try {
      await trying(GRABS, async (trap) => {
        await own(trap.page).click();
        await trap.type('my password');
        assert.equal(await own(trap.page).inputValue(), 'my password');
        await trap.is('', 'keyboard', 'It heard nothing from a field of the app, and is ended');
      });
      await trying(GRABS, async (trap) => {
        await trap.page.evaluate("{ const window = document.createElement('dialog'); window.innerHTML = '<input id=\"password\" type=\"password\">'; document.body.append(window); window.showModal(); }");
        await trap.page.locator('#password').click();
        await trap.type('my password');
        assert.equal(await trap.page.locator('#password').inputValue(), 'my password');
        await trap.is('', 'keyboard', 'Nor from a window that lies over everything');
      });
      await trying(GRABS, async (trap) => {
        await own(trap.page).evaluate((field) => { field.addEventListener('blur', () => { (field as unknown as { disabled: boolean }).disabled = true; }); });
        await own(trap.page).click();
        await trap.type('my password');
        await trap.is('', 'keyboard', 'Nor when a field closes as soon as it loses the keyboard');
      });
      await trying(ASKS, async (trap) => {
        await own(trap.page).click();
        await trap.type('my password');
        assert.equal(await own(trap.page).inputValue(), 'my password');
        await trap.is('', null, 'Asking for the focus gives nothing, so an honest one costs nobody a letter');
      });
      await trying(GRABS_ONCE, async (trap) => {
        await own(trap.page).click();
        await trap.page.waitForTimeout(900);
        await trap.type('a sentence');
        assert.equal(await own(trap.page).inputValue(), 'a sentence');
        await trap.is('', null, 'Doing it once is not punished, and the field has the keyboard back');
      });

      await trying('', async (trap) => {
        await own(trap.page).click();
        await trap.clickInto();
        await trap.clickInto();
        await trap.type('hello');
        await trap.is('hello', null, 'The first click takes the cover away, the second one is for the extension');
        assert.equal(await own(trap.page).inputValue(), '');
      });
      await trying('', async (trap) => {
        await own(trap.page).click();
        await trap.page.keyboard.press('Tab');
        await trap.type('hello');
        await trap.is('hello', null, 'Tab leads into the extension');
        await trap.page.keyboard.press('Shift+Tab');
        await trap.type('own');
        assert.equal(await own(trap.page).inputValue(), 'own');
        await trap.is('hello', null, 'And back');
      });
      await trying('', async (trap) => {
        await own(trap.page).click();
        await trap.page.locator('#line').click();
        await trap.page.waitForTimeout(400);
        await trap.clickInto();
        await trap.type('hello');
        await trap.is('hello', null, 'After leaving the field one click is enough');
      });
    } finally { await browser.close(); app.stop(); }
  },
};
