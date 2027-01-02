import assert from 'node:assert/strict';
import { cell, until } from '../stage.ts';
import type { Flow } from '../stage.ts';

export const newWhileOthers: Flow = {
  name: 'what is typed for a new record arrives, also while somebody else changes the list all the time', records: 60,
  async run(stage) {
    const title = stage.fieldId('Title');
    const [other] = await stage.records();
    assert(other);
    const page = await stage.signIn('ben', stage.projects);
    await page.getByRole('searchbox').fill('Lantern');
    await until(() => page.getByRole('grid').getAttribute('aria-rowcount'), (count) => Number(count) < 40, 'The search is done');
    let isOver = false;
    const somebody = (async () => {
      for (let turn = 0; !isOver; turn += 1) {
        await stage.site.ada.send('PATCH', stage.projectsApi + '/records', { records: [{ id: other.id, fields: { [title]: `Turn ${turn}` } }] });
        await new Promise((resolve) => { setTimeout(resolve, 15); });
      }
    })();
    const typed = Array.from({ length: 15 }, (_, at) => `Typed at once ${at}`);
    try {
      for (const text of typed) {
        await cell(page, 0, 0).click();
        await page.getByRole('button', { name: 'New record' }).first().click();
        await page.keyboard.type(text);
        await page.keyboard.press('Tab');
        await page.waitForTimeout(300);
      }
    } finally { isOver = true; await somebody; }
    // Tab does nothing until the record is there. The last text may still stand in the open cell, and the first cell takes it out of there.
    await cell(page, 0, 0).click();
    const lacking = async (): Promise<string[]> => { const all = new Set((await stage.records()).map(({ fields }) => fields[title])); return typed.filter((text) => !all.has(text)); };
    await until(lacking, (now) => now.length === 0, 'Everything that was typed is there');
  },
};
