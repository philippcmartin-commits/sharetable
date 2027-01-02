import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { request } from 'node:http';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { fingerprintOf, makeAuthority, makeServerCertificate } from '../../../packages/server/src/network/certificates.ts';
import { writeJoinLink } from '../../../packages/shared/src/api/joinLink.ts';
import { buildProgram, thisSystem } from '../../build/program.ts';
import { freePort } from '../launch.ts';
import { roomy } from '../roomy.ts';
import { fits, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

const NODE = process.platform === 'win32' ? 'node.exe' : 'node';

/** In front of a server that others would reach over the network. Here only this computer does. */
async function doorOf(url: string) {
  const authority = makeAuthority(['studio-pc.local', 'localhost'], new Date());
  const seen: string[] = [];
  const server = createServer(makeServerCertificate(authority, ['localhost', '127.0.0.1'], new Date()), (asked, answer) => {
    seen.push(`${asked.method ?? ''} ${asked.url ?? ''}`);
    if (asked.url === '/join/certificate') { answer.end(authority.certificate); return; }
    const { host } = new URL(url);
    asked.pipe(request(new URL(asked.url ?? '/', url), { method: asked.method ?? 'GET', headers: { ...asked.headers, host } }, (given) => {
      const { 'content-security-policy': _, ...headers } = given.headers;
      answer.writeHead(given.statusCode ?? 500, headers);
      given.pipe(answer);
    }).on('error', () => { answer.destroy(); }));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `https://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, seen, fingerprint: fingerprintOf(authority.certificate).replaceAll(':', '').toLowerCase(), close: () => { server.close(); server.closeAllConnections(); } };
}

/** The setup as the downloaded file starts it, with everything in one folder. */
export function guide(program: string, folder: string, port: number) {
  const [address, tab] = [join(folder, 'address.txt'), join(folder, 'tab.txt')];
  for (const file of [address, tab]) rmSync(file, { force: true });
  const child = spawn(join(program, NODE), [join(program, 'manage.js'), 'guide', '--rehearse', folder, '--port', String(port)], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
  const ended = once(child, 'exit');
  return {
    ended: async (): Promise<unknown> => (await ended)[0], stop: () => { child.kill(); },
    open: async (page: Page): Promise<void> => {
      await until(() => Promise.resolve(existsSync(address)), Boolean, 'The setup shows its window');
      await page.goto(readFileSync(address, 'utf8').trim());
    },
    /** What a browser was started with, once. */
    tab: async (): Promise<string> => {
      await until(() => Promise.resolve(existsSync(tab)), Boolean, 'The setup starts a browser');
      const given = readFileSync(tab, 'utf8').trim();
      rmSync(tab);
      assert.match(given, /^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}$/, 'Other programs can read this, so it may say nothing');
      return given;
    },
  };
}

export const guidedSetup: Flow = {
  name: 'the setup makes a Toastable with three questions, connects to one of somebody else, and repairs itself', records: 0,
  async run(stage) {
    const here = mkdtempSync(join(tmpdir(), 'toastable-guided-'));
    const program = join(here, 'program');
    const folder = join(here, 'try');
    const asked = (): string => readFileSync(join(folder, 'asked.txt'), 'utf8');
    const door = await doorOf(stage.site.url);
    const started: ReturnType<typeof guide>[] = [];
    try {
      await buildProgram(program, [thisSystem()], undefined, stage.app);
      try { linkSync(process.execPath, join(program, NODE)); } catch { copyFileSync(process.execPath, join(program, NODE)); }
      const port = await freePort();

      const first = guide(program, folder, port);
      started.push(first);
      const page = await stage.page({ width: 860, height: 780 });
      await first.open(page);
      const title = (name: string): Promise<void> => page.getByRole('heading', { level: 1, name }).waitFor();
      await title('What do you want to do?');
      await page.getByRole('link', { name: 'Create a new Toastable' }).click();
      await title('What is this computer?');
      // With the keyboard alone.
      await page.getByRole('radio', { name: 'My own, only for me' }).focus();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await title('Where shall your tables go?');
      await page.getByLabel('Folder').fill('tables');
      await page.getByRole('button', { name: 'Install' }).click();
      await page.getByRole('alert').getByText('Write all of it').waitFor();
      await page.getByLabel('Folder').fill(join(folder, 'My tables'));
      await page.getByRole('button', { name: 'Install' }).click();
      await title('Installing Toastable');
      if (process.platform === 'win32') {
        await page.getByRole('button', { name: 'Allow it' }).click({ timeout: 90_000 });
      } else if (process.platform === 'linux') await page.getByRole('button', { name: 'Go on' }).click({ timeout: 90_000 });
      await page.getByRole('heading', { name: 'Opening Toastable' }).waitFor({ timeout: 90_000 });
      await page.getByText('It opens in Chrome').waitFor();
      // Toastable itself comes in a tab of the browser of the person, with the code of the first admin. The window of the setup stays and hears of it.
      const tab = await stage.page();
      await tab.goto(await first.tab());
      await tab.getByLabel('Your name').fill('Cleo Marsh');
      assert.equal(new URL(tab.url()).origin, `http://localhost:${port}`);
      await title('Toastable is running');
      await page.getByText('It has opened in Chrome.').waitFor();
      assert.equal(await page.getByLabel('Its address').inputValue(), `http://localhost:${port}`);
      assert(!(await page.content()).includes('/setup'), 'The code stands in the window');
      await fits(page);
      await roomy(page);
      await page.getByRole('button', { name: 'Done' }).click();
      await title('You can close this window');
      assert.equal(await first.ended(), 0);
      await tab.getByLabel('Email').fill('cleo@example.com');
      for (const field of await tab.locator('input[type=password]').all()) await field.fill('nine slow trains at dusk');
      await tab.getByRole('checkbox', { name: 'Tell me when there is a newer version' }).uncheck();
      await tab.locator('button[type=submit]').click();
      await until(async () => (await fetch(`http://localhost:${port}/api/v1/setup`)).json() as Promise<{ needed: boolean }>, ({ needed }) => !needed, 'There is an admin');
      assert(existsSync(join(folder, 'My tables', 'toastable.db')));

      const second = guide(program, folder, port);
      started.push(second);
      const phone = await stage.page({ width: 400, height: 760 }, { ignoreHTTPSErrors: true });
      await second.open(phone);
      await phone.getByRole('heading', { name: 'Toastable is on this computer already' }).waitFor();
      await fits(phone);
      await phone.getByRole('link', { name: 'Connect to another one' }).click();
      const connect = async (fingerprint: string): Promise<void> => {
        await phone.getByLabel('The link').fill(writeJoinLink({ origin: door.origin, fingerprint, invite: 'an-invite-that-nobody-made', others: [] }));
        await phone.getByRole('button', { name: 'Go on' }).click();
      };
      await connect('ab'.repeat(32));
      await phone.getByRole('heading', { name: 'Not connected, because something is wrong' }).waitFor();
      await fits(phone);
      assert(!asked().includes('trust'));
      await phone.getByRole('link', { name: 'Back' }).click();
      await connect(door.fingerprint);
      await phone.getByRole('heading', { name: 'Is this the right one?' }).waitFor();
      await phone.getByText(new URL(door.origin).host).waitFor();
      assert(!asked().includes('trust'));
      assert.deepEqual([...new Set(door.seen)], ['GET /join/certificate', 'GET /api/v1/setup']);
      await phone.getByRole('button', { name: 'Connect' }).click();
      await phone.getByRole('heading', { name: 'Opening Toastable' }).waitFor();
      const theirs = await stage.page({ width: 400, height: 760 }, { ignoreHTTPSErrors: true });
      await theirs.goto(await second.tab());
      await theirs.waitForURL(`${door.origin}/invite**`);
      await phone.getByRole('heading', { name: 'You are connected' }).waitFor();
      assert(asked().includes('trust'));
      assert(door.seen.every((one) => !one.includes('an-invite')), 'The invite was sent as a part of an address');
      await phone.getByRole('button', { name: 'Done' }).click();
      assert.equal(await second.ended(), 0);

      // It would go on looking for the server that is stopped now.
      await tab.close();
      // Damaged: a file of the program is gone, and what says where the tables are.
      const installed = join(folder, 'program');
      const manage = join(installed, 'versions', readFileSync(join(installed, 'current'), 'utf8').trim());
      spawnSync(join(manage, NODE), [join(manage, 'manage.js'), 'stop'], { stdio: 'ignore', windowsHide: true });
      rmSync(join(manage, 'server.js'));
      writeFileSync(join(installed, 'settings.json'), 'damaged');
      const tables = readFileSync(join(folder, 'My tables', 'toastable.db'));
      const third = guide(program, folder, port);
      started.push(third);
      const again = await stage.page({ width: 400, height: 760 });
      await third.open(again);
      await again.getByText('A part of it is missing').waitFor();
      await fits(again);
      await again.getByRole('link', { name: 'Repair' }).click();
      await again.getByRole('heading', { level: 1, name: 'Where are your tables?' }).waitFor();
      await fits(again);
      await again.getByLabel('Folder of your tables').fill(join(folder, 'No tables'));
      await again.getByRole('button', { name: 'Repair' }).click();
      await again.getByRole('heading', { level: 1, name: 'There are no tables in this folder' }).waitFor();
      await fits(again);
      await again.getByRole('link', { name: 'Back' }).click();
      await again.getByLabel('Folder of your tables').fill(join(folder, 'My tables'));
      await again.getByRole('button', { name: 'Repair' }).click();
      await again.getByRole('heading', { level: 1, name: 'Toastable is repaired' }).waitFor({ timeout: 90_000 });
      await fits(again);
      for (const one of ['The program files were missing or damaged.', 'Toastable knows again where your tables are.']) await again.getByText(one).waitFor();
      const [copy = ''] = readdirSync(join(folder, 'My tables', 'before-update'));
      assert(readFileSync(join(folder, 'My tables', 'before-update', copy, 'toastable.db')).equals(tables), 'The copy is not what the tables were');
      assert(!existsSync(join(folder, 'No tables')), 'It made tables that nobody wanted');
      await again.getByRole('button', { name: 'Open Toastable' }).click();
      const back = await stage.page();
      await back.goto(await third.tab());
      // The account from before is still there, so it asks for it.
      await back.waitForURL(`http://localhost:${port}/**`);
      await again.getByRole('heading', { level: 1, name: 'Toastable is running' }).waitFor();
      await again.getByRole('button', { name: 'Done' }).click();
      assert.deepEqual(await (await fetch(`http://localhost:${port}/api/v1/setup`)).json(), { needed: false });
      assert.equal(await third.ended(), 0);
    } finally {
      for (const one of started) one.stop();
      door.close();
      const [version] = existsSync(join(folder, 'program', 'current')) ? [readFileSync(join(folder, 'program', 'current'), 'utf8').trim()] : [];
      if (version !== undefined) spawnSync(join(folder, 'program', 'versions', version, NODE), [join(folder, 'program', 'versions', version, 'manage.js'), 'stop'], { stdio: 'ignore', windowsHide: true });
      rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    }
  },
};
