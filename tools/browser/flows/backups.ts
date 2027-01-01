import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, parse, sep } from 'node:path';
import { restore } from '../../../packages/server/src/app/restore.ts';
import { start } from '../../../packages/server/src/app/start.ts';
import { PEOPLE } from '../demoData.ts';
import { fits, until } from '../stage.ts';
import type { Page } from 'playwright-core';
import type { Flow } from '../stage.ts';

const PASSWORD = 'Invented words, 17 of them';
export const backups: Flow = {
  name: 'a folder and a password for backups, one right now, a warning in the inbox, and going on with a restored one', records: 60,
  async run(stage) {
    // A Mac has its temp folder behind a link, and links aren't in the list of folders.
    const home = realpathSync.native(mkdtempSync(join(tmpdir(), 'toastable-flow-')));
    const target = join(home, 'copies');
    let restored: Awaited<ReturnType<typeof start>> | undefined;
    try {
      const page = await stage.signIn('ada', '/admin/server');
      await page.getByText('None. Choose a folder for backups.').waitFor();
      await page.getByRole('link', { name: 'Backups' }).first().click();
      await page.getByLabel('Folder', { exact: true }).fill(join(home, 'nowhere'));
      await page.getByRole('button', { name: 'Add' }).click();
      await page.getByText('There is no such folder').waitFor();
      await chooseFolder(page, home);
      const folders = page.getByRole('region', { name: 'Folders' });
      await folders.getByText('No backup yet').waitFor();

      await page.getByRole('button', { name: 'Set a password' }).click();
      const dialog = page.getByRole('dialog', { name: 'Password for backups' });
      await dialog.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await dialog.getByLabel('The same again').fill('something else');
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.getByText('The two passwords are not the same.').waitFor();
      await dialog.getByLabel('The same again').fill(PASSWORD);
      await dialog.getByRole('button', { name: 'Save' }).click();
      await page.getByText('New backups are encrypted.').waitFor();
      await page.getByRole('button', { name: 'Back up now' }).click();
      await folders.getByText(/Last good backup just now, .*, with a password\. 1 copy there/).waitFor();
      assert.equal(readdirSync(target).length > 0, true);

      await page.getByLabel('Every day at').selectOption('05:00');
      await page.getByLabel('Days to keep').fill('1');
      await page.getByText('A number from 2 to 365.').waitFor();
      await page.getByLabel('Days to keep').fill('30');
      await page.getByRole('button', { name: 'Save' }).click();
      await until(() => stage.site.ada.send<{ keep: number; hour: number }>('GET', '/backups'), ({ keep, hour }) => keep === 30 && hour === 5, 'The times are saved');
      await page.getByRole('button', { name: `Stop using ${target}` }).click();
      await page.getByText('No backups are made yet.').waitFor();
      await page.getByRole('button', { name: 'Undo' }).click();
      await folders.getByText(target).waitFor();
      const ben = await stage.signIn('ben', '/admin/backups');
      assert.equal(await ben.getByRole('region', { name: 'Backups' }).count(), 0);

      // At another computer, as far as Toastable can tell.
      const data = join(home, 'data');
      const answers = ['1', PASSWORD];
      const next = async (): Promise<string> => answers.shift() ?? '';
      await restore({ from: target, data, key: { protection: null }, screen: { say: () => {}, ask: next, askHidden: next }, nowMs: Date.now() });
      restored = await start({ data, port: 0, appFolder: stage.app, key: { protection: null }, freeBytes: () => 2_000_000_000 });
      const other = await stage.page();
      await other.goto(restored.url);
      await other.getByLabel('Email').fill(PEOPLE[0].email);
      await other.getByLabel('Password').fill(PEOPLE[0].password);
      await other.getByRole('button', { name: 'Sign in' }).click();
      const bar = other.getByRole('region', { name: 'Restored backup' });
      await bar.getByRole('link', { name: 'Decide how it goes on' }).click();
      await other.getByRole('button', { name: 'Go on with this one' }).click();
      await other.getByRole('dialog').getByRole('button', { name: 'Go on with this one' }).click();
      await bar.first().waitFor({ state: 'detached' });
      await other.getByRole('button', { name: 'Back up now' }).click();
      await other.getByRole('list', { name: 'Warnings' }).getByText('Less than 5 GB of free space').first().waitFor();
      await other.getByRole('link', { name: 'This server' }).click();
      await other.getByRole('button', { name: /^Notifications, 1/ }).click();
      const inbox = other.getByRole('dialog', { name: 'Notifications' });
      await inbox.getByRole('button', { name: /Less than 5 GB of free space/ }).click();
      await other.getByRole('heading', { name: 'Backups' }).waitFor();
      await other.getByRole('button', { name: 'Notifications', exact: true }).waitFor();
    } finally {
      await restored?.stop();
      rmSync(home, { recursive: true, force: true, maxRetries: 5 });
    }
  },
};

/** From the disks down to the folder of this walk, and a new one in it. */
async function chooseFolder(page: Page, home: string): Promise<void> {
  await page.getByLabel('Folder', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Choose a folder …' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose a folder' });
  const open = (name: string): Promise<void> => picker.getByRole('list', { name: 'Folders' }).getByRole('button', { name, exact: true }).click();
  const use = picker.getByRole('button', { name: 'Use this folder' });
  await picker.getByText('your tables are on this disk').first().waitFor();
  assert(await use.isDisabled(), 'A whole list of disks is no folder');
  const { root } = parse(home);
  await picker.getByRole('button', { name: `Disk ${process.platform === 'win32' ? root.slice(0, 2) : root}` }).click();
  for (const name of home.slice(root.length).split(sep)) await open(name);
  await picker.getByText('There is no folder in here.').waitFor();
  await picker.getByRole('button', { name: 'Up', exact: true }).click();
  await open(basename(home));
  await page.setViewportSize({ width: 320, height: 640 });
  await fits(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await picker.getByRole('button', { name: 'New folder' }).click();
  await picker.getByLabel('Name of the new folder').fill('a/b');
  await picker.getByRole('button', { name: 'Create' }).click();
  await picker.getByText('A folder can\'t have this name.').waitFor();
  await picker.getByLabel('Name of the new folder').fill('copies');
  await page.keyboard.press('Enter');
  await picker.getByText(join(home, 'copies')).waitFor();
  await use.click();
  await picker.waitFor({ state: 'detached' });
}
