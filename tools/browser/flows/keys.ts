import assert from 'node:assert/strict';
import { cell, panel, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const keys: Flow = {
  name: 'ticks, menus, groups and column width without a mouse, and undo for files and old values', records: 130,
  async run(stage) {
    const page = await stage.signIn('ada', stage.projects);
    const grid = page.getByRole('grid');
    const item = (name: string | RegExp) => page.getByRole('menuitem', { name });
    const active = (): Promise<string> => page.evaluate("document.getElementById(document.querySelector('[role=grid]').getAttribute('aria-activedescendant') ?? '')?.id ?? 'nothing that is drawn'");
    const hasFocus = (): Promise<unknown> => until(() => page.evaluate("document.activeElement.getAttribute('role')"), (role) => role === 'grid', 'The grid has the focus again');
    await cell(page, 3, 0).click();
    await page.keyboard.press('Shift+Space');
    await page.getByText('1 record chosen').waitFor();
    await page.keyboard.press('Shift+F10');
    await item('Choose all records').click();
    await page.getByText('130 records chosen').waitFor();
    await hasFocus();
    await page.keyboard.press('Shift+F10');
    await item('Delete 130 records').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await hasFocus();
    await page.getByRole('searchbox').fill('Lantern');
    await until(() => page.getByText(/records? chosen/).count(), (count) => count === 0, 'Another search takes the ticks away');
    await page.getByRole('searchbox').fill('');
    await until(() => grid.getAttribute('aria-rowcount'), (count) => count === '131', 'All records are back');

    // The new record is slow to arrive. What is typed until then is for it, not for the cell that was chosen before.
    const [before, address] = [await cell(page, 3, 0).innerText(), '**/records'];
    await page.route(address, async (route) => { if (route.request().method() === 'POST') await new Promise((done) => { setTimeout(done, 700); }); await route.continue().catch(() => undefined); });
    await cell(page, 3, 0).click();
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('Early birx');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('d');
    await page.locator('[data-editor]').waitFor();
    await page.keyboard.type(' sings');
    await page.keyboard.press('Enter');
    // The same with the mouse. The button that was clicked must not get it.
    await page.getByRole('button', { name: 'New record' }).first().click();
    await page.keyboard.type('A quick fox');
    await page.locator('[data-editor]').waitFor();
    await page.keyboard.press('Enter');
    await page.unroute(address);
    await page.getByRole('gridcell', { name: 'A quick fox' }).click({ button: 'right' });
    await item('Delete record').click();
    await until(() => grid.getAttribute('aria-rowcount'), (count) => count === '132', 'Only one was made, and it is gone again');
    await page.getByRole('gridcell', { name: 'Early bird sings' }).click({ button: 'right' });
    await item('Delete record').click();
    await until(() => grid.getAttribute('aria-rowcount'), (count) => count === '131', 'The new record is gone again');
    await page.keyboard.press('ControlOrMeta+Home');
    // The rows at the top may have to be fetched again.
    await until(() => cell(page, 3, 0).innerText(), (text) => text !== '', 'The first rows are there again');
    assert.equal(await cell(page, 3, 0).innerText(), before, 'The cell that was chosen before is as it was');

    await cell(page, 3, 4).click();
    await page.keyboard.press('Alt+ArrowDown');
    await item('Width').click();
    await page.getByLabel('Width in pixels').fill('300');
    await page.keyboard.press('Enter');
    await until(() => cell(page, 3, 4).evaluate((one) => (one as unknown as { offsetWidth: number }).offsetWidth), (width) => width === 300, 'The column is 300 wide');
    await hasFocus();
    await page.keyboard.press('Alt+ArrowDown');
    await item('Summary').click();
    await page.getByRole('menuitemradio', { name: 'Sum', exact: true }).click();
    await page.getByRole('button', { name: /^Summary of Budget/ }).getByText('€').waitFor();

    await cell(page, 3, 1).click();
    await page.keyboard.press('Alt+ArrowDown');
    await item('Group by it').click();
    await page.locator('[id^=group-]').first().waitFor();
    await cell(page, 0, 1).click();
    await page.keyboard.press('ArrowUp');
    const rows = async (): Promise<number> => Number(await grid.getAttribute('aria-rowcount'));
    const [open, head] = [await rows(), await active()];
    assert.match(head, /^group-/);
    await page.keyboard.press('ArrowLeft');
    await until(rows, (now) => now < open, 'The group is closed');
    await page.keyboard.press('ArrowRight');
    await until(rows, (now) => now === open, 'The group is open again');
    await page.keyboard.press('ArrowDown');
    assert.equal(await active(), 'cell-0-1');
    await grid.evaluate((one) => { one.scrollTop = 3000; });
    await cell(page, 90, 1).waitFor();
    assert.equal(await active(), 'cell-0-1');
    await page.keyboard.press('ControlOrMeta+Home');
    await cell(page, 0, 1).waitFor();

    await page.keyboard.press('Space');
    await panel(page).waitFor();
    const id = page.url().split('/').at(-1)?.split('?')[0] ?? '';
    const names = async (): Promise<string> => ((await stage.site.ada.send<{ fields: Record<string, { filename: string }[] | null> }>('GET', `${stage.projectsApi}/records/${id}`)).fields[stage.fieldId('Files')] ?? []).map(({ filename }) => filename).join();
    await panel(page).locator('input[type=file]').setInputFiles(['a', 'b'].map((name) => ({ name: `${name}.txt`, mimeType: 'text/plain', buffer: Buffer.from(name) })));
    await until(names, (now) => now === 'a.txt,b.txt', 'Two files are uploaded');
    await page.getByRole('button', { name: /^Undo: Files, 2 new files/ }).click();
    await until(names, (now) => now === '', 'One undo takes both files away');
    await page.getByRole('button', { name: /^Redo: Files, 2 new files/ }).click();
    await until(names, (now) => now === 'a.txt,b.txt', 'Redo brings both back');
  },
};
