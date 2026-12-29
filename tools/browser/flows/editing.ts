import assert from 'node:assert/strict';
import { cell, shows, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const editing: Flow = {
  name: 'typing, pasting 200 rows, filling down, undo and redo', records: 120,
  async run(stage) {
    const [title, budget] = [stage.fieldId('Title'), stage.fieldId('Budget')];
    const before = await stage.records();
    const page = await stage.signIn('ada', stage.projects);
    const old = await cell(page, 3, 0).innerText();
    await cell(page, 3, 0).click();
    await page.keyboard.type('Typed anew');
    await page.keyboard.press('Enter');
    await until(() => stage.records(), (now) => now[3]?.fields[title] === 'Typed anew', 'The typed title was not saved');
    await page.keyboard.press('ControlOrMeta+z');
    await shows(cell(page, 3, 0), old);
    await page.keyboard.press('ControlOrMeta+y');
    await shows(cell(page, 3, 0), 'Typed anew');

    // From the last row on, so one record is changed and 199 are new. One text has a line break and quotes; a field of one line makes a space of the break.
    await page.evaluate(`navigator.clipboard.writeText(${JSON.stringify(Array.from({ length: 200 }, (_, at) => (at === 1 ? '"Two\nlines and ""quotes"""' : `Pasted ${at}`)).join('\n'))})`);
    await page.keyboard.press('ControlOrMeta+End');
    await cell(page, 119, 0).waitFor({ state: 'attached' }).catch(() => {});
    await cell(page, 119, 0).click({ timeout: 3000 }).catch(async () => { await page.keyboard.press('Home'); });
    const count = async (): Promise<number> => Number(await page.getByRole('grid').getAttribute('aria-rowcount'));
    const rows = await count();
    await page.keyboard.press('ControlOrMeta+v');
    const more = page.getByRole('dialog').getByRole('button').last();
    await until(async () => await more.isVisible() || await count() > rows, (hasBegun) => hasBegun, 'Pasting asks something or begins');
    if (await more.isVisible().catch(() => false)) await more.click();
    await until(count, (now) => now === rows + 199, 'Pasting 200 rows on the last one makes 199 records');
    await until(async () => (await stage.site.ada.send<{ count?: number; records: unknown[] }>('POST', `${stage.projectsApi}/records/query`, { filter: { match: 'all', items: [{ field: title, operator: 'is', value: 'Two lines and "quotes"' }] } })).records.length, (found) => found === 1, 'The text with a line break is not one record');
    await page.keyboard.press('ControlOrMeta+z');
    await until(count, (now) => now === rows, 'Undo takes the pasted records away');

    await page.keyboard.press('ControlOrMeta+Home');
    await cell(page, 0, 4).click();
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('ControlOrMeta+d');
    const filled = await until(() => stage.records(), (now) => now[2]?.fields[budget] === now[0]?.fields[budget], 'Filling down did not reach the third record');
    assert.equal(filled[1]?.fields[budget], before[0]?.fields[budget]);
    await page.keyboard.press('ControlOrMeta+z');
    await until(() => stage.records(), (now) => now[1]?.fields[budget] === before[1]?.fields[budget] && now[2]?.fields[budget] === before[2]?.fields[budget], 'Undo gives both values back');
  },
};
