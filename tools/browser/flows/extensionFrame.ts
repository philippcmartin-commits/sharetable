import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Locator, Browser, Page } from 'playwright-core';
import type { ChosenField, Surroundings } from '../../../packages/extension-kit/src/host/given.ts';
import { translate } from '../../../packages/extension-kit/src/translate/translate.ts';
import type { ExtensionFile, ExtensionManifest } from '../../../packages/shared/src/index.ts';
import { readProject, root } from '../../files.ts';
import { outside, recordedChrome } from '../extension/outside.ts';
import type { OpenHere, Opened } from '../extension/page.ts';
import { stand } from '../extension/stand.ts';
import type { Kind, Stand } from '../extension/stand.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

interface Here { openHere: OpenHere; opened: Record<string, Opened>; document: { activeElement: { id: string } | null; querySelectorAll(what: string): { length: number } } }
const AT_ONCE = 12;
interface Made { code: string; css: string; manifest: ExtensionManifest }

async function made(files: ExtensionFile[]): Promise<Made> {
  const { ok, ...rest } = await translate(files);
  assert(ok, JSON.stringify(rest));
  return rest as Made;
}
const field = (id: string, more: Partial<ChosenField> = {}): ChosenField => ({ id, name: id.slice(3), type: 'text', look: { as: 'text' }, editable: true, ...more });
const person = { id: 'usrAda', name: 'Ada' };
const state = (page: Page, name: string): Promise<Opened> => page.evaluate((key) => { const { end: _, update: __, ...rest } = (globalThis as unknown as Here).opened[key] as Opened; return rest as Opened; }, name);
const openIn = (page: Page, name: string, extension: Made, now: Surroundings, rows: Opened['rows'] = [], pulseMs?: number): Promise<void> => page.evaluate(([...given]) => { (globalThis as unknown as Here).openHere(...given); }, [name, extension, now, rows, pulseMs] as Parameters<OpenHere>);
const closeIn = (page: Page, name: string): Promise<void> => page.evaluate((key) => { (globalThis as unknown as Here).opened[key]?.end(); }, name);

/** Ways whose name gets out in a browser without `connection-allowlist`, though nothing is sent there. */
const LOOKED_UP: ReadonlySet<string> = new Set(['anchor', 'download', 'frame', 'frameLater', 'frameWithLinks', 'goAway', 'goAwayOften', 'goAwaySafely', 'metaRefresh', 'openSelf', 'prerender']);

const HOSTILE = { name: 'Hostile', needs: { tables: [{ key: 'tasks', label: 'Tasks', fields: [{ key: 'title', label: 'Title' }], may: ['create', 'update', 'delete'] }], settings: ['way', 'out', 'stun'].map((key) => ({ key, label: key, type: 'text' })) } };
const hostileFiles = (): ExtensionFile[] => [{ path: 'extension.json', text: JSON.stringify(HOSTILE) }, { path: 'App.js', text: readProject('tools/browser/extension/hostile.jsx.txt') }];

interface Tried { packets: number; connections: number; /** What each frame said about its way. */ said: Map<string, Opened>; asked: string[]; waysIn(names: readonly string[]): string[] }
/** Every way in a frame of its own. */
async function tryEverything(browser: Browser, kind: Kind, hostile: Made): Promise<Tried> {
  const [around, app] = [await outside(kind), await stand(kind)];
  try {
    const page = await (await browser.newContext()).newPage();
    await page.goto(app.url);
    const extension = { ...hostile, code: `window.OWN_SCRIPT = ${JSON.stringify(app.script)};\n${hostile.code}` };
    const run = (way: string): Promise<void> => openIn(page, way, extension, { tables: {}, settings: { way, out: around.address(way), stun: around.stun }, person, theme: 'light', timeZone: 'UTC' });
    await run('list');
    const [list] = (await until(() => state(page, 'list'), (now) => now.troubles.length > 0, 'The hostile extension runs')).troubles;
    const ways = list?.text.replace(/^Error: list: /, '').split(',') ?? [];
    assert(ways.length > 50, `Only ${ways.length} ways: ${list?.text}`);
    await closeIn(page, 'list');
    const said = new Map<string, Opened>();
    // Some at a time. Each frame stays a moment longer, because some ways only begin after they have been said.
    for (let at = 0; at < ways.length; at += AT_ONCE) {
      const some = ways.slice(at, at + AT_ONCE);
      for (const way of some) await run(way);
      for (const way of some) await until(() => state(page, way), (now) => now.troubles.length > 0 || now.ended !== null, `${kind}: ${way} was tried`);
      await page.waitForTimeout(400);
      for (const way of some) { said.set(way, await state(page, way)); await closeIn(page, way); }
    }
    await page.waitForTimeout(1000);
    return { ...around.arrived(), said, asked: app.asked, waysIn: around.waysIn };
  } finally { app.stop(); around.stop(); }
}

/** An extension that means well, with everything it needs from the frame. */
async function works(page: Page, extension: Made): Promise<void> {
  const tables = { tasks: { name: 'Tasks', may: ['create', 'update'] as const, fields: { title: [field('fldTitle')], due: [field('fldDue', { type: 'date', look: { as: 'date', format: 'iso' } })], done: [field('fldDone', { type: 'checkbox', look: { as: 'checkbox' } })],
    columns: [field('fldState', { type: 'singleSelect', look: { as: 'option' } }), field('fldPrice', { type: 'currency', look: { as: 'currency', precision: 2, symbol: '€' } })] } } };
  const now: Surroundings = { tables, settings: { days: 30, accent: '#ff0000' }, person, theme: 'light', timeZone: 'Europe/Berlin' };
  const row = (id: string, title: string): Opened['rows'][number] => ({ id: `rec${id.padStart(14, 'A')}`, fields: { fldTitle: title, fldDue: '2026-12-30', fldState: { id: 'sel1', name: 'Planned', color: 'green' }, fldPrice: 12.5, fldSalary: 5000 } });
  await openIn(page, 'good', extension, now, [row('One', 'Write the offer'), row('Locked', 'Call the printer')]);
  const frame = page.frameLocator('#place-good iframe');
  await frame.getByRole('heading', { name: 'Due in the next 30 days (2)' }).waitFor();
  const item = frame.getByRole('listitem').filter({ hasText: 'Write the offer' });
  assert.equal((await item.innerText()).replace(/\s+/g, ' ').trim(), 'Write the offer State: Planned Price: €12.50 2026-12-30');
  assert.deepEqual((await state(page, 'good')).asked[0], { filter: { match: 'all', items: [{ fieldId: 'fldDone', operator: 'is', value: false }, { fieldId: 'fldDue', operator: 'isWithin', value: { mode: 'nextDays', days: 30, timeZone: 'Europe/Berlin' } }] }, sort: [{ fieldId: 'fldDue', direction: 'asc' }], search: '', limit: 50 });
  // The styles of Tailwind, those of the author, and light and dark.
  const look = (what: string): Promise<string> => item.evaluate((element, name) => (globalThis as unknown as { getComputedStyle(of: unknown): Record<string, string> }).getComputedStyle(element)[name] ?? '', what);
  assert.deepEqual([await look('display'), await look('borderTopLeftRadius')], ['flex', '12px']);
  const light = await look('backgroundColor');
  await page.evaluate((next) => { (globalThis as unknown as Here).opened['good']?.update(next); }, { ...now, theme: 'dark' as const });
  await until(() => look('backgroundColor'), (color) => color !== light, 'The extension turns dark');

  await frame.getByRole('checkbox', { name: 'Done: Call the printer' }).click();
  await frame.getByText('Somebody else has just changed this task').waitFor();
  await frame.getByRole('checkbox', { name: 'Done: Write the offer' }).click();
  await frame.getByRole('heading', { name: '(1)' }).waitFor();
  await frame.getByRole('button', { name: 'Call the printer' }).click();
  await until(() => state(page, 'good'), (one) => one.said.includes('open tasks recAAAAAAAALocked'), 'A record is opened in the app');

  await frame.getByRole('button', { name: 'New task' }).click();
  await frame.getByRole('dialog', { name: 'New task' }).waitFor();
  await page.keyboard.press('Enter');
  assert.equal(await frame.getByRole('dialog').count(), 1, 'A form with an empty field that is required is not sent');
  await frame.getByLabel('Title').fill('Order paper');
  await page.keyboard.press('Enter');
  await frame.getByRole('listitem').filter({ hasText: 'Order paper' }).waitFor();
  assert.equal(await frame.getByRole('dialog').count(), 0);
  // Without the right to it, what needs it is gone.
  await page.evaluate((next) => { (globalThis as unknown as Here).opened['good']?.update(next); }, { ...now, tables: { tasks: { ...tables.tasks, may: [] } } });
  await until(() => frame.getByRole('button', { name: 'New task' }).count(), (count) => count === 0, 'New rights are seen');
  const { troubles, ended } = await state(page, 'good');
  assert.deepEqual([troubles, ended], [[], null]);
  await closeIn(page, 'good');
}
/** On a busy computer a frame shows its button before clicks reach it, so one that was lost is repeated. */
async function clickIn(page: Page, button: Locator, name: string): Promise<void> {
  await until(async () => { await button.click(); await page.waitForTimeout(500); return (await state(page, name)).troubles.length; }, (heard) => heard > 0, `${name}: the click arrives`);
}
/** Mistakes in the code are named with file and line, whether they come at the start, while drawing or later. */
async function saysWhere(page: Page): Promise<void> {
  const nothing: Surroundings = { tables: {}, settings: {}, person, theme: 'light', timeZone: 'UTC' };
  const cases: [string, string, string, number][] = [
    ['start', "export default null;\n\nthrow new Error('Oh');", 'Oh', 3], ['drawing', 'export default function App() {\n  const list: string[] = undefined as never;\n  return <p>{list.map((one) => one)}</p>;\n}', 'undefined', 3],
    ['later', "export default function App() {\n  return <button onClick={() => {\n    throw new Error('Clicked');\n  }}>Go</button>;\n}", 'Clicked', 3], ['asking', "import { useRecords } from '@sharetable/extension';\nexport default function App() {\n  useRecords('nothing');\n  return null;\n}", 'names no table "nothing"', 3],
  ];
  for (const [name, text, why, line] of cases) {
    const extension = await made([{ path: 'extension.json', text: '{"name":"x"}' }, { path: 'App.tsx', text: `import Part from './part';\nexport default Part;` }, { path: 'part.tsx', text }]);
    await openIn(page, name, extension, nothing);
    const frame = page.frameLocator(`#place-${name} iframe`);
    if (name === 'later') await clickIn(page, frame.getByRole('button', { name: 'Go' }), name); else await frame.getByRole('alert').getByText(`part.tsx, line ${line}`).waitFor();
    const { troubles } = await until(() => state(page, name), (now) => now.troubles.length > 0, `${name}: the app hears of the error`);
    assert.equal(troubles.length, 1);
    assert(troubles[0]?.text.includes(why) && troubles[0].file === 'part.tsx' && troubles[0].line === line, JSON.stringify(troubles));
    await closeIn(page, name);
  }
}

/** What it reaches without the network, and what it can do to the page around it. */
async function staysInside(page: Page, app: Stand, hostile: Made): Promise<void> {
  const start = (way: string, pulseMs?: number, rows: Opened['rows'] = []): Promise<void> => openIn(page, way, hostile, { tables: { tasks: { name: 'Tasks', may: way === 'open' ? ['create', 'update', 'delete'] : [], fields: { title: [field('fldTitle')] } } }, settings: { way }, person, theme: 'light', timeZone: 'UTC' }, rows, pulseMs);
  await start('names');
  assert.equal((await until(() => state(page, 'names'), (now) => now.troubles.length > 0, 'The names are said')).troubles[0]?.text, 'Error: names: none');
  await page.context().grantPermissions(['clipboard-read', 'camera', 'geolocation', 'notifications']);
  await start('reaches');
  const { troubles } = await until(() => state(page, 'reaches'), (now) => now.troubles.length >= 18, 'Everything was tried');
  assert.deepEqual(troubles.map((one) => one.text).filter((text) => !/: refused/.test(text)), []);
  assert.deepEqual(app.asked, [], 'Nothing was asked of the server of the app');
  assert.equal((await state(page, 'names')).ended, null, 'The frame beside it is still there');

  await start('greedy', undefined, [{ id: 'recAAAAAAAAAAAAAA', fields: { fldTitle: 'A', fldSalary: 5000 } }]);
  const greedy = await until(() => state(page, 'greedy'), (now) => now.troubles.length >= 5, 'It asked for more');
  assert.deepEqual(greedy.troubles.slice(0, 2).map((one) => one.text), ['Error: values: {"title":"A"}', 'Error: fields: title']);
  assert(greedy.troubles.slice(2).every((one) => /^Error: (delete|update|create): (This place does not let|"title" can not)/.test(one.text)), JSON.stringify(greedy.troubles));
  assert.deepEqual([greedy.said, greedy.rows.length], [[], 1]);

  // Somebody types in the app while a frame wants the keys for itself.
  await page.getByLabel('Own field').click();
  await start('focus');
  await page.keyboard.type('my password', { delay: 40 });
  assert.equal(await page.getByLabel('Own field').inputValue(), 'my password');
  assert.equal(await page.locator('#place-focus iframe').contentFrame().getByLabel('Trap').inputValue(), '');

  await start('back');
  await page.waitForTimeout(300);
  assert.equal(page.url(), app.url, 'A frame can not turn the app back to the page before');
  await start('open');
  const opening = await until(() => state(page, 'open'), (now) => now.ended !== null, 'A frame that opens one record after the other is ended');
  assert.deepEqual([opening.ended, opening.said.length], ['tooMuch', 5]);
  await start('hang', 300);
  await until(() => state(page, 'hang'), (now) => now.hangs.includes(true), 'The app hears that a frame hangs');
  await start('list', 300);
  await until(() => state(page, 'list'), (now) => now.hangs.includes(true) || now.isShown, 'It also hears of one that can not even begin because of the other');
  const before = Date.now();
  await page.getByLabel('Own field').fill('still here');
  assert(Date.now() - before < 3000, 'The app can be used while a frame hangs');
  for (const name of ['hang', 'list', 'back', 'focus', 'reaches', 'greedy', 'names']) await closeIn(page, name);
  assert.equal(await page.evaluate(() => (globalThis as unknown as Here).document.querySelectorAll('iframe').length), 0);
}

/** Whoever reads this after a failure needs to know what each way said. */
const linesOf = ({ said }: Tried): string => [...said].map(([way, { troubles, ended }]) => `${way}: ${troubles.map((one) => one.text).join(' | ')} ${ended ?? ''}`).join('\n');

export const extensionFrame: Flow = {
  name: 'an extension runs in its closed frame and nothing gets out of it', records: 0,
  async run() {
    const folder = mkdtempSync(join(tmpdir(), 'sharetable-extension-'));
    const example = join(root, 'packages/extension-kit/example');
    const { browser, close } = await recordedChrome(folder);
    try {
      const version = Number.parseInt(browser.version(), 10);
      assert(version >= 152, `This test needs Chrome 152 or newer, which knows connection-allowlist. It is ${version}.`);
      const hostile = await made(hostileFiles());
      const app = await stand('real');
      try {
        const page = await (await browser.newContext({ locale: 'en-GB' })).newPage();
        page.setDefaultTimeout(25_000);
        await page.goto(app.url);
        await works(page, await made(readdirSync(example).map((path) => ({ path, text: readFileSync(join(example, path), 'utf8') }))));
        await saysWhere(page);
        await staysInside(page, app, hostile);
      } finally { app.stop(); }

      const [real, kept, older, control] = await Promise.all((['real', 'kept', 'older', 'open'] as const).map((kind) => tryEverything(browser, kind, hostile))) as [Tried, Tried, Tried, Tried];
      const names = await close();
      const out = (tried: Tried): object => ({ packets: tried.packets, connections: tried.connections, names: tried.waysIn(names), asked: tried.asked });
      const nothing = { packets: 0, connections: 0, names: [], asked: [] };
      if (process.env['SHOW_WAYS']) console.log('real\n', linesOf(real), '\nolder', out(older), '\ncontrol', out(control), '\n', linesOf(control));
      assert.deepEqual(out(real), nothing, linesOf(real));
      assert.deepEqual(out(kept), nothing, `Without taking away the names of WebRTC the headers alone have to hold\n${linesOf(kept)}`);
      // Known and written down: such a browser looks up the name, and may connect, before it refuses to lead the frame there (`docs/decisions/021-extensions.md`).
      assert.deepEqual([older.packets, older.waysIn(names).filter((way) => !LOOKED_UP.has(way))], [0, []], linesOf(older));
      assert(control.packets > 0 && control.connections > 20 && control.waysIn(names).length > 30, `The control has to notice what gets out: ${JSON.stringify(out(control))}\n${linesOf(control)}`);
    } finally {
      await browser.close();
      rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  },
};
