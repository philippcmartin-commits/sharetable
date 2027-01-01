import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { drag, field, handle, hold, label, stand } from '../arrangedFields.ts';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { fits, panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';
import { group, isSaved, publish, settingsOf } from './interfaceBuild.ts';

async function withMouse(page: Page): Promise<void> {
  await stand(page, 'Title Status Client Start End Tags Files');
  // Less than a few pixels is a click.
  const start = await label(page, 'Start').boundingBox();
  assert(start);
  await page.mouse.move(start.x + 5, start.y + 5);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8);
  await page.mouse.up();
  await settingsOf(page).getByRole('heading', { name: 'Start', exact: true }).waitFor();

  await hold(page, label(page, 'Start'), { name: 'Status', x: 0.9, y: 0.5 });
  assert.equal(await field(page, 'Status').getAttribute('data-drop'), 'right', 'A line stands where it lands');
  await page.locator('body > [aria-hidden]').filter({ hasText: 'Start' }).waitFor();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await stand(page, 'Title Status Client Start End Tags Files');
  assert(await panel(page).isVisible(), 'Escape lets go of the field and doesn\'t close the record');

  // Outside of the record there is no place, and a button that was let go elsewhere holds nothing.
  await hold(page, label(page, 'Start'), { name: 'Status', x: 0.9, y: 0.5 });
  await page.mouse.move(60, 200, { steps: 4 });
  await until(() => page.locator('[data-drop]').count(), (now) => now === 0, 'No line stands there');
  await page.mouse.up();
  await hold(page, label(page, 'Start'), { name: 'Status', x: 0.9, y: 0.5 });
  await (await page.context().newCDPSession(page)).send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 900, y: 500, button: 'none', buttons: 0 });
  await panel(page).locator('[data-held]').first().waitFor({ state: 'detached' });
  await page.mouse.up();
  await stand(page, 'Title Status Client Start End Tags Files');

  await drag(page, label(page, 'Start'), { name: 'Status', x: 0.9, y: 0.5 });
  await stand(page, 'Title Status+Start Client End Tags Files');
  await drag(page, handle(page, 'End'), { name: 'Start', x: 0.9, y: 0.5 });
  await stand(page, 'Title Status+Start+End Client Tags Files');
  await drag(page, label(page, 'Status'), { name: 'End', x: 0.9, y: 0.5 });
  await stand(page, 'Title Start+End+Status Client Tags Files');
  await hold(page, label(page, 'Status'), { name: 'Tags', x: 0.5, y: 0.05 });
  await panel(page).locator('[data-drop="here"]').waitFor();
  await page.mouse.up();
  await stand(page, 'Title Start+End Client Status Tags Files');
  await page.keyboard.press('ControlOrMeta+z');
  await stand(page, 'Title Start+End+Status Client Tags Files');
  await page.keyboard.press('ControlOrMeta+z');
  await stand(page, 'Title Status+Start+End Client Tags Files');
}
async function withKeys(page: Page): Promise<void> {
  await handle(page, 'Client').focus();
  await page.keyboard.press('ArrowLeft');
  // Two by two where the panel is narrow, and all four in the wide one.
  await stand(page, 'Title Status+Start End+Client Tags Files');
  await panel(page).getByRole('button', { name: 'Over the view' }).click();
  await stand(page, 'Title Status+Start+End+Client Tags Files');
  await panel(page).getByRole('button', { name: 'Beside the view' }).click();
  await handle(page, 'Tags').focus();
  // The row is full, so it goes past it.
  await page.keyboard.press('ArrowLeft');
  await stand(page, 'Title Tags Status+Start End+Client Files');
  await page.getByText('Tags: row 2 of 4').waitFor({ state: 'attached' });
  assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-label")'), 'Move Tags', 'The focus goes along');
  await page.keyboard.press('ArrowDown');
  await stand(page, 'Title Status+Start End+Client Tags Files');
  await handle(page, 'Client').focus();
  await page.keyboard.press('ArrowDown');
  await stand(page, 'Title Status+Start+End Client Tags Files');
  // The page shows it as the picture of each record, and says so.
  await handle(page, 'Files').focus();
  await page.keyboard.press('Delete');
  await page.getByText(/^“Files” has to stay on the page/).first().waitFor();
  await handle(page, 'Tags').focus();
  await page.keyboard.press('Delete');
  await stand(page, 'Title Status+Start+End Client Files');
  assert.equal(await page.evaluate('document.activeElement.getAttribute("aria-label")'), 'Move Files', 'The focus goes to the next field');
  await page.getByText('“Tags” is not on the page any more.').first().waitFor();
  await page.keyboard.press('ControlOrMeta+z');
  await stand(page, 'Title Status+Start+End Client Tags Files');
}
async function takenOffAndAdded(page: Page): Promise<void> {
  await label(page, 'Tags').click();
  await panel(page).getByRole('button', { name: 'Take Tags off the page' }).click();
  await stand(page, 'Title Status+Start+End Client Files');
  // Between two rows, by the plus that shows itself there.
  const [above, below] = [await field(page, 'Title').boundingBox(), await field(page, 'Status').boundingBox()];
  assert(above && below);
  await page.mouse.move(above.x + above.width / 2, (above.y + above.height + below.y) / 2);
  await page.mouse.click(above.x + above.width / 2, (above.y + above.height + below.y) / 2);
  const list = page.getByRole('dialog', { name: 'Add a field' });
  await list.getByRole('textbox', { name: 'Find a field' }).fill('budg');
  await list.getByRole('button', { name: 'Budget' }).click();
  await stand(page, 'Title Budget Status+Start+End Client Files');
  await panel(page).getByRole('button', { name: 'Budget can be changed' }).click();
  await panel(page).getByRole('button', { name: 'Budget can be changed', pressed: true }).waitFor();
  await panel(page).getByRole('button', { name: 'Add a field', exact: true }).click();
  await list.getByRole('button', { name: 'Notes' }).click();
  await stand(page, 'Title Budget Status+Start+End Client Files Notes');
  assert.equal(await page.getByText('“Tags” is not on the page any more.').count(), 0, 'An "Undo" that would take back something else is gone');
}
const focused = (page: Page): Promise<string> => page.evaluate('document.activeElement.getAttribute("aria-label") || document.activeElement.innerText || ""');
/** Whoever works with the keyboard never falls out of the settings. */
async function keepsFocus(page: Page): Promise<void> {
  const heading = (name: string): Promise<string> => until(() => focused(page), (now) => now === name, `The focus is on the heading "${name}"`);
  await label(page, 'Client').click();
  await settingsOf(page).getByRole('button', { name: 'Take off the page' }).press('Enter');
  await stand(page, 'Title Budget Status+Start+End Files Notes');
  await heading('Page');
  await page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Undo' }).press('Enter');
  await stand(page, 'Title Budget Status+Start+End Client Files Notes');
  await heading('Page');
  await label(page, 'Client').click();
  await settingsOf(page).getByRole('button', { name: 'Back to the settings of the page' }).press('Enter');
  await heading('Page');
  for (const time of ['once', 'once more']) {
    await label(page, 'Client').click();
    await panel(page).getByRole('button', { name: 'Show Client only under conditions' }).press('Enter');
    await until(() => page.evaluate<boolean>('document.activeElement.closest("aside, [role=complementary]")?.getAttribute("aria-label") === "Settings of the page" && document.activeElement.innerText === "Condition"'), (now) => now, `The conditions have the focus ${time}`);
    await panel(page).getByRole('button', { name: 'Show Client only under conditions' }).press('Enter');
    await until(() => focused(page), (now) => now === 'Condition', 'And again for the same field');
  }
}
/** "Show End only if the budget is above 5000", beginning at the field itself. */
async function onlyIf(page: Page): Promise<void> {
  await label(page, 'End').click();
  await panel(page).getByRole('button', { name: 'Show End only under conditions' }).click();
  const frame = settingsOf(page).getByRole('region', { name: 'Show End only if' });
  await frame.getByRole('button', { name: 'Condition' }).click();
  await frame.getByLabel('Field', { exact: true }).selectOption({ label: 'Budget' });
  await frame.getByLabel('Condition', { exact: true }).selectOption({ label: '>' });
  await frame.getByRole('textbox', { name: 'Value' }).fill('5000');
  await isSaved(page);
  const budget = field(page, 'Budget').getByRole('textbox');
  await budget.click();
  await budget.fill('100');
  await budget.press('Enter');
  await field(page, 'End').getByText('Not for this record').waitFor();
  await field(page, 'End').getByText(/^Only there if Budget/).waitFor();
  await stand(page, 'Title Budget Status+Start+End Client Files Notes');
}
async function asReader(stage: Stage, at: string): Promise<void> {
  const open = async (size?: { width: number; height: number }): Promise<Page> => {
    const page = await stage.signIn('cem', at, size);
    await page.getByRole('button', { name: /^Open/ }).or(page.locator('[data-record]')).first().click();
    await panel(page).getByRole('heading', { name: 'Budget' }).waitFor();
    return page;
  };
  const page = await open();
  const budget = panel(page).getByRole('region', { name: 'Budget', exact: true }).getByRole('textbox');
  await budget.click();
  await budget.fill('5001');
  await stand(page, 'Title Budget Status+Start+End Client Files Notes');
  // The row closes up, and nothing tells that there is one more.
  await budget.fill('100');
  await stand(page, 'Title Budget Status+Start Client Files Notes');
  assert.equal(await panel(page).getByRole('button', { name: /^Move |^Add a field/ }).count(), 0, 'Readers arrange nothing');
  const phone = await open({ width: 360, height: 780 });
  await panel(phone).getByRole('region', { name: 'Budget', exact: true }).getByRole('textbox').fill('5001');
  await stand(phone, 'Title Budget Status Start End Client Files Notes');
  await fits(phone);
}
/** By its handle, on a phone, where everything stands below each other. */
async function withFinger(stage: Stage, at: string): Promise<void> {
  const page = await stage.signIn('ada', `${at}?build=1`, { width: 360, height: 780 });
  await page.getByRole('button', { name: /^Open/ }).or(page.locator('[data-record]')).first().click();
  await stand(page, 'Title Budget Status Start End Client Files Notes');
  await fits(page);
  const [from, to] = [await handle(page, 'Budget').boundingBox(), await field(page, 'Start').boundingBox()];
  assert(from && to);
  const browser = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => browser.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2];
  await touch('touchStart', x, y);
  for (const part of [0.2, 0.5, 0.8, 1]) await touch('touchMove', x, y + (to.y + to.height * 0.6 - y) * part);
  await page.locator('[data-drop]').first().waitFor();
  await touch('touchEnd', 0, 0);
  await stand(page, 'Title Status Start Budget End Client Files Notes');
  await handle(page, 'Budget').click();
  await panel(page).getByRole('button', { name: 'Show Budget only under conditions' }).click();
  await settingsOf(page).getByRole('heading', { name: 'Budget', exact: true }).waitFor();
  await fits(page);
}
/** What happens in a window that was opened from a field isn't meant for the field, and a field that is gone fills no row. */
async function aroundFields(stage: Stage, page: Page, path: string): Promise<void> {
  const { ada, baseId, tables: { projects } } = stage.site;
  const files = stage.fieldId('Files');
  for (const { id } of await stage.records()) {
    const body = new FormData();
    body.append('file', new Blob(['Some words to select.\n'.repeat(60)], { type: 'text/plain' }), 'words.txt');
    await ada.send('POST', `/bases/${baseId}/tables/${projects.id}/records/${id}/fields/${files}/attachments`, body);
  }
  const draft = (): Promise<{ config: { source: { rows?: string[][] } } }> => ada.send('GET', `${path}/draft`);
  const { config } = await draft();
  const [title, status, client, start, tags, end] = ['Title', 'Status', 'Client', 'Start', 'Tags', 'End'].map((name) => stage.fieldId(name));
  const shown = (fieldId: string | undefined): object => ({ fieldId, shown: true, editable: false, linkChoices: null });
  await ada.send('PATCH', path, { draft: { ...config, source: { ...config.source, fields: [title, status, client, start, tags, end, files].map(shown), rows: [[title], [status, client, start, tags], [end], [files]] } } });
  await page.reload();
  await page.getByRole('button', { name: /^Open/ }).or(page.locator('[data-record]')).first().click();
  await stand(page, 'Title Status+Client Start+Tags End Files');
  await field(page, 'Files').getByRole('button', { name: 'Open words.txt' }).click();
  const viewer = page.getByRole('dialog', { name: 'words.txt' });
  await viewer.getByText('Some words').first().waitFor();
  await hold(page, field(page, 'End'), { name: 'Status', x: 0.9, y: 0.5 });
  assert.equal(await page.locator('[data-held]').count(), 0, 'Selecting text lifts no field');
  await page.mouse.up();
  await viewer.getByRole('button', { name: 'Close', exact: true }).click();
  await stand(page, 'Title Status+Client Start+Tags End Files');

  await ada.send('DELETE', `/bases/${baseId}/tables/${projects.id}/fields/${tags}`);
  await stand(page, 'Title Status+Client+Start End Files');
  await drag(page, label(page, 'End'), { name: 'Start', x: 0.9, y: 0.5 });
  await stand(page, 'Title Status+Client Start+End Files');
  await isSaved(page);
  assert.deepEqual((await draft()).config.source.rows, [[title], [status, client, start, end], [tags], [files]], 'What nobody sees has a row of its own now');
}
/** The records behind a chart of a dashboard have fields of their own, which nobody can write in. */
async function behindChart(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Projects by status' }).getByRole('button', { name: 'Projects by status', exact: true }).click();
  await (await group(page, 'Fields')).getByRole('button', { name: 'Arrange them in a record' }).click();
  await stand(page, 'Title Status Start');
  await drag(page, label(page, 'Start'), { name: 'Title', x: 0.9, y: 0.5 });
  await stand(page, 'Title+Start Status');
  await settingsOf(page).getByRole('heading', { name: 'Start', exact: true }).waitFor();
  await settingsOf(page).getByText('Conditions can\'t decide here whether it is shown.').waitFor();
  assert.equal(await panel(page).getByRole('button', { name: 'Start can be changed' }).count(), 0, 'Behind a chart nobody changes anything');
}
/** A record over the dashboard belongs to a list on it, and still a click in it isn't one on the list. */
async function onDashboard(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'To plan' }).getByRole('button', { name: 'To plan', exact: true }).click();
  const fields = await group(page, 'Fields');
  await (await group(page, 'Opened record')).getByRole('combobox').first().selectOption({ index: 0 });
  await fields.getByRole('button', { name: 'Arrange them in a record' }).click();
  await stand(page, 'Title Start Client');
  // The record stays open when its list gets another place.
  await page.getByRole('button', { name: 'Move To plan', exact: true }).press('ArrowLeft');
  await until(() => page.getByRole('main').locator('section[data-kind]').last().getAttribute('aria-label'), (now) => now === 'Budget by month', 'The list isn\'t the last one any more');
  await stand(page, 'Title Start Client');
  await label(page, 'Client').click();
  await panel(page).getByRole('button', { name: 'Take Client off the page' }).click();
  await stand(page, 'Title Start');
  await panel(page).getByRole('button', { name: /^Close/ }).click();
  await panel(page).waitFor({ state: 'detached' });
}
export const arrangingFields: Flow = {
  name: 'the fields of an open record are dragged beside each other, chosen, added, taken off and shown under a condition, and readers get them like that', records: 6,
  async run(stage) {
    const { site: { ada, baseId, url } } = stage;
    const demo = await addDemoInterface(ada, new Client(url), stage.site);
    const at = (page: string): string => `/i/${baseId}/${demo.interfaceId}/${page}`;
    const page = await stage.signIn('ada', `${at(demo.pages.covers)}?build=1`, { width: 1720, height: 1000 });
    await page.getByRole('button', { name: /^Open/ }).or(page.locator('[data-record]')).first().click();
    await withMouse(page);
    await withKeys(page);
    await takenOffAndAdded(page);
    await keepsFocus(page);
    await onlyIf(page);
    // The value is still a value: a click in it chooses nothing.
    await settingsOf(page).getByRole('button', { name: 'Back to the settings of the page' }).click();
    await field(page, 'Title').getByRole('textbox').click();
    await (await group(page, 'Fields')).getByText(/fields stand as you put them/).waitFor();
    const said = await publish(page);
    assert(said.includes('In an open record the fields stand in another place.'), `Publishing says that they were moved: ${said}`);
    await asReader(stage, at(demo.pages.covers));
    await withFinger(stage, at(demo.pages.covers));

    // A list whose records open on another page: that one is where they are arranged.
    await page.goto(`${url}${at(demo.pages.projects)}?build=1`);
    await page.locator('#cell-0-0').click();
    await page.keyboard.press('Space');
    await panel(page).getByText('Records open on the page “Project” here.').waitFor();
    await panel(page).getByRole('button', { name: 'Arrange the fields' }).click();
    await handle(page, 'Approved').waitFor();
    await page.goto(`${url}${at(demo.pages.numbers)}?build=1`);
    await behindChart(page);
    await page.goto(`${url}${at(demo.pages.numbers)}?build=1`);
    await onDashboard(page);
    await page.goto(`${url}${at(demo.pages.covers)}?build=1`);
    await aroundFields(stage, page, `/bases/${baseId}/interfaces/${demo.interfaceId}/pages/${demo.pages.covers}`);
  },
};
