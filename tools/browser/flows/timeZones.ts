import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { cell, fits, panel, until } from '../stage.ts';
import type { Flow } from '../stage.ts';
import { addShowroom, beginSync, columnOf, next, passwordIfAsked, syncsIn, tableIn } from '../syncData.ts';

export const timeZones: Flow = {
  name: 'a copy in another time zone shows the times of its source, and somebody is asked', records: 60,
  async run(stage) {
    const { ada: api, baseId, url } = stage.site;
    const meeting = stage.fieldId('Meeting');
    const [record] = await stage.records();
    assert(record);
    // Seven in the evening in UTC is two in the afternoon in New York.
    await api.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: record.id, fields: { [meeting]: '2026-12-14T19:00:00.000Z' } }] });
    const showroom = await addShowroom(stage, 'editor');
    const early = await api.send<{ id: string; tableId: string }>('POST', `/bases/${showroom}/syncs`, { sourceTableId: stage.site.tables.projects.id, name: 'Plan', fields: [stage.fieldId('Title'), meeting].map((fieldId) => ({ fieldId, goesBack: true })) });
    const options = (tableId: string, name: string, base = showroom) => tableNamed(tableId, base).then((table) => (table.fields.find((one) => one.id === columnOf(table, name))?.options as { timeZone?: string | null }));
    const tableNamed = async (id: string, base: string) => { const { tables } = await api.send<{ tables: Parameters<typeof columnOf>[0][] }>('GET', `/bases/${base}`); return tables.find((one) => one.id === id)!; };
    const zoneOf = async (tableId: string) => (await options(tableId, 'Meeting')).timeZone;

    // The base moves to New York: the window says what moves with it.
    const ada = await stage.signIn('ada', stage.projects);
    await cell(ada, 0, 0).waitFor();
    await ada.getByRole('button', { name: 'More about the base Productions' }).click();
    await ada.getByRole('menuitem', { name: 'Name and time zone' }).click();
    const settings = ada.getByRole('dialog', { name: 'Change "Productions"' });
    await choose(ada, 'Time zone', 'New York');
    await settings.getByText('Projects: Meeting').waitFor();
    await settings.getByText(/14:00 in Berlin is 0\d:00 in New York/).waitFor();
    await settings.getByRole('button', { name: 'Save' }).click();
    await settings.waitFor({ state: 'detached' });
    await until(() => zoneOf(early.tableId), (now) => now === 'America/New_York', 'The copy that was there follows');

    // Beside the time that is written stands its zone, and the settings of the field say which one counts.
    // It is far to the right, and only what can be seen is drawn. Keys that come faster than the page draws would go past it.
    await cell(ada, 0, 0).click();
    for (let right = 0; right < 30 && await ada.getByRole('columnheader', { name: 'Meeting' }).count() === 0; right += 1) {
      await ada.keyboard.press('ArrowRight');
      await ada.evaluate('new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done); }); })');
    }
    await ada.getByRole('columnheader', { name: 'Meeting' }).click({ button: 'right' });
    await ada.getByRole('menuitem', { name: 'Change field', exact: true }).click();
    const change = ada.getByRole('dialog', { name: 'Change "Meeting"' });
    await change.getByRole('button', { name: 'Time zone: As the base: America/New York' }).waitFor();
    await change.getByText(/Now it is \d\d:\d\d there/).waitFor();
    await ada.keyboard.press('Escape');
    await change.waitFor({ state: 'detached' });

    // A new sync asks. What the window shows first is what one gets.
    await ada.goto(`${url}/${showroom}`);
    const dialog = await beginSync(ada);
    await next(dialog, 'Step 2 of 5: Fields');
    const asks = dialog.getByRole('group', { name: 'In which time zone the copy shows times' });
    assert.equal(await asks.count(), 0, 'Without a time there is nothing to ask');
    await dialog.getByRole('checkbox', { name: /^Meeting/ }).check();
    await asks.getByText('The two bases have different time zones: New York and Berlin.').waitFor();
    await asks.getByRole('button', { name: 'Time zone of "Meeting": As in the source: New York' }).waitFor();
    assert.equal(await asks.getByRole('checkbox', { name: 'Write it into the fields of the source' }).isChecked(), true);
    await asks.getByRole('checkbox', { name: 'Write it into the fields of the source' }).uncheck();
    await next(dialog, 'Step 3 of 5: Records');
    await next(dialog, 'Step 4 of 5: Which way');
    await next(dialog, 'Step 5 of 5: Look at it once more');
    await dialog.getByRole('button', { name: 'Make the sync' }).click();
    const made = ada.getByRole('dialog', { name: 'The sync is made' });
    await passwordIfAsked(ada, PEOPLE[0].password, made);
    await made.getByText('All records are here.').waitFor();
    await made.getByRole('button', { name: 'Open the table' }).click();
    const copy = await tableIn(stage, showroom, 'Projects');
    assert.equal(await zoneOf(copy.id), 'America/New_York');
    await ada.getByRole('columnheader', { name: /^Meeting .*Shows times in New York, not in Berlin as the base/ }).waitFor();
    await ada.getByRole('gridcell', { name: /14\/12\/2026.*14:00|14\.12\.2026.*14:00/ }).first().waitFor();

    // The sync from before still has the question. Whoever writes the answer into the source ends it for all.
    await ada.goto(`${url}/${showroom}/${early.tableId}`);
    await ada.getByText('Nobody has said yet in which time zone this table shows its times.').waitFor();
    await ada.getByRole('link', { name: 'Open the sync' }).click();
    const card = ada.getByRole('article', { name: 'Plan' });
    await card.getByText('Nobody has said yet in which time zone the copy shows these times: Meeting').waitFor();
    await ada.setViewportSize({ width: 360, height: 740 });
    await fits(ada);
    await card.getByRole('button', { name: 'Save' }).click();
    await card.getByText('Nobody has said yet').waitFor({ state: 'detached' });
    await ada.setViewportSize({ width: 1380, height: 860 });
    assert.equal((await options(stage.site.tables.projects.id, 'Meeting', baseId)).timeZone, 'America/New_York', 'It stands in the source now');
    assert((await syncsIn(stage, showroom)).every(({ zones }) => zones === null));

    // A time that is written in the copy is meant in the zone that stands beside it.
    await ada.goto(`${url}/${showroom}/${early.tableId}`);
    await cell(ada, 0, 1).dblclick();
    await ada.getByText('New York', { exact: true }).waitFor();
    await ada.keyboard.press('ControlOrMeta+a');
    await ada.keyboard.type('14/12/2026 16:30');
    await ada.keyboard.press('Enter');
    await until(async () => (await stage.records())[0]?.fields[meeting], (now) => now === '2026-12-14T21:30:00.000Z', 'The moment reaches the source');
    await cell(ada, 0, 1).click();
    await ada.keyboard.press('Space');
    await panel(ada).getByRole('heading', { name: /Meeting/ }).getByRole('img', { name: /Shows times in New York/ }).waitFor();
  },
};
/** In a list with a search. */
async function choose(page: Page, label: string, name: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${label}: `) }).click();
  await page.keyboard.type(name);
  await page.getByRole('option', { name: new RegExp(name) }).first().click();
}
