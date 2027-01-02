import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildProgram, thisSystem } from '../../build/program.ts';
import { freePort } from '../launch.ts';
import { roomy } from '../roomy.ts';
import { fits, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { visit } from './cookiesBlocked.ts';
import { guide } from './guidedSetup.ts';

const NODE = process.platform === 'win32' ? 'node.exe' : 'node';
/** `TOASTABLE_PICTURES=<folder>` keeps pictures of the pages, light and dark, small and large. */
const PICTURES = process.env['TOASTABLE_PICTURES'];

export const otherBrowser: Flow = {
  name: 'when Toastable does not start in the usual browser, the setup says so after 20 seconds and opens it in another one', records: 0,
  async run(stage) {
    const here = mkdtempSync(join(tmpdir(), 'toastable-other-'));
    const [program, folder] = [join(here, 'program'), join(here, 'try')];
    let setup: ReturnType<typeof guide> | undefined;
    try {
      await buildProgram(program, [thisSystem()], undefined, stage.app);
      try { linkSync(process.execPath, join(program, NODE)); } catch { copyFileSync(process.execPath, join(program, NODE)); }
      const port = await freePort();
      setup = guide(program, folder, port);
      const page = await stage.page({ width: 860, height: 820 });
      const title = (name: string, timeout = 25_000): Promise<void> => page.getByRole('heading', { level: 1, name }).waitFor({ timeout });
      const picture = async (name: string): Promise<void> => {
        await fits(page); await roomy(page);
        if (PICTURES === undefined) return;
        mkdirSync(PICTURES, { recursive: true });
        for (const colorScheme of ['light', 'dark'] as const) for (const width of [360, 860]) {
          await page.emulateMedia({ colorScheme });
          await page.setViewportSize({ width, height: 820 });
          await page.screenshot({ path: join(PICTURES, `${name}-${colorScheme}-${width}.png`), fullPage: true });
        }
      };
      await setup.open(page);
      await page.getByRole('link', { name: 'Create a new Toastable' }).click();
      await page.getByRole('radio', { name: 'My own, only for me' }).check();
      await page.getByRole('button', { name: 'Go on' }).click();
      await page.getByLabel('Folder').fill(join(folder, 'My tables'));
      await page.getByRole('button', { name: 'Install' }).click();
      await title('Opening Toastable', 90_000);
      await picture('opening');

      const url = `http://localhost:${port}`;
      const given = await setup.tab();
      await visit(url, false, async (context) => {
        const blocked = await context.newPage();
        await blocked.goto(given);
        await blocked.getByRole('heading', { name: 'Your browser blocks cookies' }).waitFor();
        await title('Don’t you see Toastable?', 40_000);
      });
      await page.getByRole('alert').getByText('Chrome went to Toastable, but it hasn’t started there.').waitFor();
      await page.getByText(`allow this address: ${url}`).waitFor();
      await picture('late');
      await page.getByRole('button', { name: 'Open in Edge' }).click();
      const other = await stage.page();
      await other.goto(await setup.tab());
      await other.getByRole('heading', { name: 'Set up Toastable' }).waitFor();
      await title('Toastable is running');
      assert.match(readFileSync(join(folder, 'asked.txt'), 'utf8'), /openTab usual\nopenTab edge\n/);
      await picture('running');
      await page.getByText('You don’t see it?').click();
      await picture('running-help');
      await page.getByRole('button', { name: 'Always open Toastable with Edge' }).click();
      await until(() => page.getByRole('button', { name: 'Always open' }).count(), (count) => count === 0, 'It is kept');
      assert.equal((JSON.parse(readFileSync(join(folder, 'app', 'app.json'), 'utf8')) as { browser: string }).browser, 'edge');

      // As in the app, where the first page leads there.
      await page.goto(new URL('browser', page.url()).href);
      await title('Open Toastable with');
      assert(await page.getByRole('radio', { name: 'Edge' }).isChecked());
      await picture('choice');
      await page.getByRole('radio', { name: 'Firefox' }).check();
      await page.getByRole('button', { name: 'Save' }).click();
      await page.getByRole('link', { name: 'Open Toastable with Firefox' }).waitFor();
      await picture('home');
      await page.goto(new URL('done', page.url()).href);
      await title('You can close this window');
      await picture('done');
      await page.close();
      assert.equal(await setup.ended(), 0);
    } finally {
      setup?.stop();
      const current = join(folder, 'program', 'current');
      if (existsSync(current)) {
        const version = join(folder, 'program', 'versions', readFileSync(current, 'utf8').trim());
        spawnSync(join(version, NODE), [join(version, 'manage.js'), 'stop'], { stdio: 'ignore', windowsHide: true });
      }
      rmSync(here, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    }
  },
};
