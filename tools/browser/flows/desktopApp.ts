import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MoveState } from '../../../packages/shared/src/index.ts';
import { buildProgram, thisSystem } from '../../build/program.ts';
import { Client } from '../client.ts';
import { freePort } from '../launch.ts';
import { roomy } from '../roomy.ts';
import { fits, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { guide } from './guidedSetup.ts';

const NODE = process.platform === 'win32' ? 'node.exe' : 'node';
/** `TOASTABLE_PICTURES=<folder>` keeps pictures of the pages, light and dark, small and large. */
const PICTURES = process.env['TOASTABLE_PICTURES'];
const [EMAIL, OLD, NEW] = ['cleo@example.com', 'nine slow trains at dusk', 'eleven quiet boats at dawn'];

export const desktopApp: Flow = {
  name: 'the small app shows how Toastable is and which copies there are, switches the start and the icon, restarts it, and makes a new password', records: 0,
  async run(stage) {
    const here = mkdtempSync(join(tmpdir(), 'toastable-app-'));
    const [program, folder, copies] = [join(here, 'program'), join(here, 'try'), join(here, 'Copies')];
    mkdirSync(copies);
    let app: ReturnType<typeof guide> | undefined;
    try {
      await buildProgram(program, [thisSystem()], undefined, stage.app);
      try { linkSync(process.execPath, join(program, NODE)); } catch { copyFileSync(process.execPath, join(program, NODE)); }
      const port = await freePort();
      const url = `http://localhost:${port}`;
      app = guide(program, folder, port);
      const page = await stage.page({ width: 860, height: 820 });
      const title = (name: string, timeout = 30_000): Promise<void> => page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ timeout });
      const go = async (path: string): Promise<void> => { await page.goto(new URL(path, page.url()).href); };
      const picture = async (name: string): Promise<void> => {
        for (const width of [360, 860]) { await page.setViewportSize({ width, height: 820 }); await fits(page); await roomy(page); }
        if (PICTURES === undefined) return;
        mkdirSync(PICTURES, { recursive: true });
        // Nobody who sees a picture needs the folders of this computer.
        await page.evaluate(`{
          const [real, shown] = ${JSON.stringify([here, 'D:\\Studio'])};
          const all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (all.nextNode()) all.currentNode.nodeValue = all.currentNode.nodeValue.replaceAll(real, shown);
          for (const field of document.querySelectorAll('input')) if (field.value.includes(real)) field.value = field.value.replaceAll(real, shown);
        }`);
        for (const colorScheme of ['light', 'dark'] as const) for (const width of [360, 860]) {
          await page.emulateMedia({ colorScheme });
          await page.setViewportSize({ width, height: 820 });
          await page.screenshot({ path: join(PICTURES, `${name}-${colorScheme}-${width}.png`), fullPage: true });
        }
      };
      const state = (): { at: string; phase: string } => JSON.parse(readFileSync(join(folder, 'program', 'state.json'), 'utf8')) as { at: string; phase: string };

      await app.open(page);
      await page.getByRole('link', { name: 'Create a new Toastable' }).click();
      await page.getByRole('radio', { name: 'My own, only for me' }).check();
      await page.getByRole('button', { name: 'Go on' }).click();
      for (const name of ['Start Toastable when I sign in to this computer', 'Put Toastable on the desktop']) if (await page.getByRole('checkbox', { name }).count() > 0) assert(await page.getByRole('checkbox', { name }).isChecked());
      await picture('setup');
      await page.getByLabel('Folder').fill(join(folder, 'My tables'));
      await page.getByRole('button', { name: 'Install' }).click();
      await title('Opening Toastable', 90_000);
      const first = await stage.page();
      await first.goto(await app.tab());
      await first.getByLabel('Your name').fill('Cleo Marsh');
      await first.getByLabel('Email').fill(EMAIL);
      for (const field of await first.locator('input[type=password]').all()) await field.fill(OLD);
      await first.getByRole('checkbox', { name: 'Tell me when there is a newer version' }).uncheck();
      await first.locator('button[type=submit]').click();
      await until(async () => (await fetch(`${url}/api/v1/setup`)).json() as Promise<{ needed: boolean }>, ({ needed }) => !needed, 'There is an admin');
      await first.close();

      const cleo = new Client(url);
      await cleo.send('POST', '/session', { email: EMAIL, password: OLD });
      const { id: workspace } = await cleo.send('POST', '/workspaces', { name: 'Studio' });
      const { id: base } = await cleo.send('POST', `/workspaces/${workspace}/bases`, { name: 'Garden plans', timeZone: 'UTC' });
      const { id: move } = await cleo.send<MoveState>('POST', `/bases/${base}/snapshots`, { name: 'Secret name' });
      await until(() => cleo.send<MoveState>('GET', `/moves/${move}`), ({ status }) => status === 'ready', 'The snapshot is taken');
      await cleo.send('PATCH', '/backups', { folders: [copies] });
      await cleo.send('POST', '/backups/take', {});
      const file = join(folder, 'program', 'copies.json');
      // The server looks every 20 seconds.
      await until(() => Promise.resolve(existsSync(file) ? readFileSync(file, 'utf8') : ''), (text) => text.includes('Garden plans') && /"good": ?\{/.test(text), 'The copies are written down');
      assert(!readFileSync(file, 'utf8').includes('Secret name'));

      await go('home');
      await page.getByText('It is running').waitFor();
      assert.equal(await page.getByText('Look at “Copies of your tables”').count(), 0);
      const before = state().at;
      const start = page.getByRole('switch', { name: 'Start when I sign in' });
      assert.equal(await start.getAttribute('aria-checked'), 'true');
      await picture('home');
      await start.click();
      await page.getByText('It is off: after the next start').waitFor();
      assert.deepEqual([await start.getAttribute('aria-checked'), state().at], ['false', before], 'What runs goes on');
      await start.click();
      await page.getByText('If you switch this off').waitFor();
      const icon = page.getByRole('switch', { name: 'Toastable on the desktop' });
      if (await icon.count() > 0) { await icon.click(); await until(() => icon.getAttribute('aria-checked'), (is) => is === 'false', 'The icon is gone'); }

      await page.getByRole('link', { name: 'Copies of your tables' }).click();
      await title('Copies of your tables');
      for (const text of [copies, 'Garden plans', 'taken by hand']) await page.getByText(text).first().waitFor();
      await picture('copies');
      await page.getByRole('button', { name: 'Open in Toastable' }).click();
      await title('Opening Toastable');
      const tab = await stage.page();
      await tab.goto(await app.tab());
      // Whoever wants to change something there has to sign in.
      await tab.getByLabel('Password').waitFor();
      assert.equal(new URL(tab.url()).origin, url);
      await tab.close();

      await go('troubles');
      await title('Something isn’t right');
      await picture('troubles');
      await go('white-page');
      await picture('white-page');
      await go('kept-out');
      await picture('kept-out');
      await go('always-on');
      await picture('always-on');
      await go('troubles');
      await page.getByRole('button', { name: 'Restart Toastable' }).click();
      await title('Toastable', 90_000);
      assert.notEqual(state().at, before);

      await go('password');
      await page.getByLabel('Email address of the account').fill('nobody@example.com');
      await page.getByRole('button', { name: 'Set a new password' }).click();
      await page.getByText('No account that may sign in has this address').waitFor({ timeout: 90_000 });
      await picture('password');
      await page.getByLabel('Email address of the account').fill(EMAIL);
      await page.getByRole('button', { name: 'Set a new password' }).click();
      await title('Opening Toastable', 90_000);
      const reset = await stage.page();
      await reset.goto(await app.tab());
      await reset.getByLabel('New password').fill(NEW);
      await reset.getByRole('button', { name: 'Save password' }).click();
      await reset.getByText('Your new password is saved').waitFor();
      await title('Toastable is running');
      await assert.rejects(new Client(url).send('POST', '/session', { email: EMAIL, password: OLD }));
      await new Client(url).send('POST', '/session', { email: EMAIL, password: NEW });
      await reset.close();
      await go('done');
      await page.close();
      assert.equal(await app.ended(), 0);
    } finally {
      app?.stop();
      const current = join(folder, 'program', 'current');
      if (existsSync(current)) {
        const version = join(folder, 'program', 'versions', readFileSync(current, 'utf8').trim());
        spawnSync(join(version, NODE), [join(version, 'manage.js'), 'stop'], { stdio: 'ignore', windowsHide: true });
      }
      rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    }
  },
};
