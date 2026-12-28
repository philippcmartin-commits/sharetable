import assert from 'node:assert/strict';
import type { WorkspaceAccessAnswer } from '../../../packages/shared/src/index.ts';
import { PEOPLE } from '../demoData.ts';
import { until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const workspaceAccess: Flow = {
  name: 'who may do what in a whole workspace, what is different in which base, and why', records: 3,
  async run(stage) {
    const { ada: owner, workspaceId, baseId, benId } = stage.site;
    const given = (): Promise<WorkspaceAccessAnswer> => owner.send<WorkspaceAccessAnswer>('GET', `/workspaces/${workspaceId}/access`);
    await owner.send('POST', `/workspaces/${workspaceId}/bases`, { name: 'Archive', timeZone: 'Europe/Berlin' });
    const page = await stage.signIn('ada');
    const dialog = page.getByRole('dialog');
    const ben = await stage.signIn('ben');
    const unread = async (): Promise<number> => Number(/, (\d+) unread/.exec(await ben.getByRole('button', { name: /^Notifications/ }).getAttribute('aria-label') ?? '')?.[1] ?? 0);
    await until(unread, (now) => now > 0, 'He has notifications from before');
    const before = await unread();
    const tab = (name: string): Promise<void> => page.getByRole('navigation', { name: 'Access sections' }).getByRole('button', { name }).click();

    await page.getByRole('button', { name: 'More about Studio North' }).click();
    await page.getByRole('menuitem', { name: 'Access' }).click();
    await page.getByRole('row', { name: /Ada Lund/ }).waitFor();
    assert.equal(new URL(page.url()).pathname, `/access/${workspaceId}`);

    // A role up here leaves the base alone in which Ben has another one, and the dialog says so before.
    await page.getByRole('button', { name: 'Give a role' }).click();
    await dialog.getByLabel('Who').selectOption({ label: 'Ben Okoye' });
    await dialog.getByLabel('Role').selectOption({ label: 'Viewer' });
    await dialog.getByText('Ben Okoye already has another role in some bases, and it counts there instead: Productions (Editor).').waitFor();
    await dialog.getByRole('button', { name: 'Give the role' }).click();
    await page.getByRole('row', { name: /Ben Okoye/ }).waitFor();
    // He is told at once, goes on working, and sees the other base without loading the page again.
    await ben.getByRole('main').getByRole('link', { name: /Archive/ }).waitFor();
    await until(unread, (now) => now === before + 1, 'The number at his bell goes up by one');
    await ben.getByRole('button', { name: /^Notifications/ }).click();
    await ben.getByRole('button', { name: /Ada Lund gave you the role "Viewer".*Workspace: Studio North/ }).click();
    await until(unread, (now) => now === before, 'Opening it marks it as read');
    await tab('Bases');
    await page.getByRole('listitem').filter({ hasText: 'Productions' }).getByText('Ben Okoye: Editor instead of Viewer').waitFor();
    await page.getByRole('heading', { name: 'The same as in the workspace' }).waitFor();

    // Why he may write in the one base and not in the other.
    await tab('Check');
    await page.getByLabel('Person').selectOption({ label: 'Ben Okoye' });
    await page.getByLabel('Where').selectOption({ label: 'Base: Archive' });
    await page.getByRole('button', { name: 'Check access' }).click();
    await page.getByText('What Ben Okoye may do').waitFor();
    await page.getByRole('row', { name: /Not allowed.*Role "Viewer" on the workspace, given directly/ }).first().waitFor();
    await page.getByLabel('Where').selectOption({ label: 'Base: Productions' });
    await page.getByRole('button', { name: 'Check access' }).click();
    await page.getByRole('row', { name: /Allowed.*Role "Editor" on the base, given directly/ }).first().waitFor();

    // Taking the other role away: then the one of the workspace counts.
    await tab('Bases');
    await page.getByRole('button', { name: 'Take away Editor from Ben Okoye on Productions' }).click();
    await dialog.getByText('After that, what the workspace says counts for Ben Okoye.').waitFor();
    await dialog.getByRole('button', { name: 'Take away' }).click();
    await until(given, ({ roles }) => !roles.some(({ principal, scope }) => principal.id === benId && scope.id === baseId), 'The role on the base is gone');
    // That is less, so he has to sign in again, and the page says why.
    await ben.getByText('You were signed out, for example because your role has changed or because you were away for long.').waitFor();

    // A right for the whole workspace.
    await tab('Separate');
    await page.getByRole('button', { name: 'Give a right' }).click();
    await dialog.getByLabel('Who').selectOption({ label: 'Ben Okoye' });
    await dialog.getByLabel('Right').selectOption({ label: 'Export' });
    await dialog.getByRole('button', { name: 'Give the right' }).click();
    await page.getByRole('row', { name: /Ben Okoye.*Export/ }).waitFor();
    assert.equal((await given()).permissions[0]?.scope.level, 'workspace');

    // The page of a base leads here. Whoever doesn't manage the workspace has no such entry and no such page.
    await page.goto(`${stage.site.url}/${baseId}/access`);
    await page.getByRole('link', { name: 'on the workspace' }).click();
    await page.getByRole('row', { name: /Ben Okoye/ }).waitFor();
    await ben.getByLabel('Email').fill(PEOPLE[1].email);
    await ben.getByLabel('Password').fill(PEOPLE[1].password);
    await ben.getByRole('button', { name: 'Sign in' }).click();
    await ben.getByRole('button', { name: 'More about Studio North' }).click();
    assert.equal(await ben.getByRole('menuitem', { name: 'Access' }).count(), 0);
    await ben.goto(`${stage.site.url}/access/${workspaceId}`);
    await ben.getByText('You do not have the permission for this').waitFor();
  },
};
