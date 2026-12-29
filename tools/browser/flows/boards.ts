import assert from 'node:assert/strict';
import type { Locator, Page } from 'playwright-core';
import { until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const DAY = 86_400_000;
const NAME = 'Moved on the boards';
/** With a stop on the way, because a drag only begins after some pixels. */
async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
  const [start, end] = [await from.boundingBox(), await to.boundingBox()];
  assert(start && end, 'Both ends of the drag are on the screen');
  await page.mouse.move(start.x + 30, start.y + 10);
  await page.mouse.down();
  await page.mouse.move(start.x + 45, start.y + 20, { steps: 3 });
  await page.mouse.move(end.x + end.width / 2, end.y + Math.min(80, end.height / 2), { steps: 8 });
  await page.mouse.up();
}
async function viewOf(stage: Stage, name: string, config: object): Promise<string> {
  const filter = { match: 'all', items: [{ fieldId: stage.fieldId('Title'), operator: 'contains', value: NAME }] };
  const { id } = await stage.site.ada.send<{ id: string }>('POST', `${stage.projectsApi}/views`, { name, personal: false, config: { filter, sort: [], fields: [], color: null, ...config } });
  return `${stage.site.url}${stage.projects}/${id}`;
}

export const boards: Flow = {
  name: 'a card goes to another stack and a date to another day, and both come back, also when the server is slow or away', records: 60,
  async run(stage) {
    const [title, status, start, end] = ['Title', 'Status', 'Start', 'End'].map((name) => stage.fieldId(name)) as [string, string, string, string];
    const now = new Date();
    // The month that is on the screen has a 10th and a 17th, and neither is at its edge.
    const tenth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 10);
    const text = (time: number): string => new Date(time).toISOString().slice(0, 10);
    const cell = (page: Page, time: number): Locator => page.locator(`[data-day="${time / DAY}"]`);
    const planned = (await stage.records()).map(({ fields }) => fields[status] as { id: string; name: string } | undefined).find((option) => option?.name === 'Planned');
    assert(planned, 'The demo has a planned project');
    const { records: [made] } = await stage.site.ada.send<{ records: { id: string }[] }>('POST', `${stage.projectsApi}/records`,
      { records: [{ fields: { [title]: NAME, [status]: planned.id, [start]: text(tenth), [end]: text(tenth + DAY) } }] });
    assert(made);
    const saved = async (): Promise<Record<string, unknown>> =>
      (await stage.site.ada.send<{ records: { id: string; fields: Record<string, unknown> }[] }>('POST', `${stage.projectsApi}/records/query`,
        { filter: { match: 'all', items: [{ field: title, operator: 'contains', value: NAME }] } })).records[0]?.fields ?? {};
    const stackOf = async (): Promise<string | undefined> => ((await saved())[status] as { name: string } | undefined)?.name;
    const days = async (): Promise<unknown> => { const all = await saved(); return [all[start], all[end]].join(' '); };

    const page = await stage.signIn('ben');
    const card = page.locator(`[data-record="${made.id}"]`).first();
    await page.goto(await viewOf(stage, 'Board', { type: 'kanban', stackFieldId: status, coverFieldId: null }));
    await card.waitFor();
    assert.equal(await stackOf(), 'Planned');
    const other = page.locator('[data-stack]').filter({ hasNot: page.locator(`[data-record="${made.id}"]`) }).nth(1);
    const wanted = (await other.getAttribute('aria-label'))?.split(',')[0];
    await drag(page, card, other);
    await until(stackOf, (is) => is === wanted, `The card should be in ${wanted}`);
    await page.locator(`[data-stack][aria-label^="${wanted}"] [data-record="${made.id}"] [data-open]`).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await until(stackOf, (is) => is === 'Planned', 'Undo brings the card back');

    await page.goto(await viewOf(stage, 'Calendar', { type: 'calendar', startFieldId: start, endFieldId: end }));
    await cell(page, tenth).locator(`[data-record="${made.id}"]`).waitFor();
    await drag(page, card, cell(page, tenth + 7 * DAY));
    await until(days, (is) => is === `${text(tenth + 7 * DAY)} ${text(tenth + 8 * DAY)}`, 'Start and end should be a week later');
    await cell(page, tenth + 7 * DAY).locator(`[data-record="${made.id}"] [data-open]`).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await until(days, (is) => is === `${text(tenth)} ${text(tenth + DAY)}`, 'Undo brings both dates back');
    await cell(page, tenth).locator(`[data-record="${made.id}"]`).waitFor();

    // Three quick keys while the server is slow: the bar goes forward day by day and never back, although the answers come one after the other.
    const RECORDS = '**/records';
    await page.route(RECORDS, async (route) => { if (route.request().method() === 'PATCH') await new Promise((resolve) => { setTimeout(resolve, 400); }); await route.continue(); });
    await page.evaluate(`window.seenDays = []; window.watchDays = new MutationObserver(() => {
      const day = Number(document.querySelector('[data-day] [data-record="${made.id}"]')?.closest('[data-day]')?.dataset.day);
      if (day && day !== window.seenDays.at(-1)) window.seenDays.push(day);
    }); window.watchDays.observe(document.body, { subtree: true, childList: true, attributes: true })`);
    await card.locator('[data-open]').focus();
    for (const time of [1, 2, 3]) {
      await page.keyboard.press('Shift+ArrowRight');
      await cell(page, tenth + time * DAY).locator(`[data-record="${made.id}"]`).waitFor();
    }
    await until(days, (is) => is === `${text(tenth + 3 * DAY)} ${text(tenth + 4 * DAY)}`, 'Three keys are three days');
    await page.waitForTimeout(300);
    const seen = await page.evaluate<number[]>('window.watchDays.disconnect(), window.seenDays');
    assert.deepEqual([seen.at(-1), seen], [tenth / DAY + 3, seen.toSorted((one, other) => one - other)], 'The bar never jumps back');
    await page.unroute(RECORDS);

    // Someone else was faster: the person is asked, as in the grid.
    const move = async (): Promise<void> => { await card.locator('[data-open]').focus(); await page.keyboard.press('Shift+ArrowRight'); };
    const isFirst = { now: true };
    await page.route(RECORDS, async (route) => {
      if (route.request().method() === 'PATCH' && isFirst.now) { isFirst.now = false; await stage.site.ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: made.id, fields: { [start]: text(tenth) } }] }); }
      await route.continue();
    });
    await move();
    await page.getByRole('dialog', { name: 'Someone else was faster' }).getByRole('button', { name: 'Keep theirs' }).click();
    await until(days, (is) => is === `${text(tenth)} ${text(tenth + 4 * DAY)}`, 'The dates of the other person stay');
    await page.unroute(RECORDS);

    // The server can't be reached: the change isn't lost, and can be saved later.
    await cell(page, tenth).locator(`[data-record="${made.id}"]`).waitFor();
    await page.route(RECORDS, (route) => (route.request().method() === 'PATCH' ? route.abort() : route.continue()));
    await move();
    const notice = page.getByRole('alert').filter({ hasText: 'One value is not saved yet' });
    await notice.waitFor();
    await page.unroute(RECORDS);
    await notice.getByRole('button', { name: 'Try again' }).click();
    await until(days, (is) => is === `${text(tenth + DAY)} ${text(tenth + 5 * DAY)}`, 'The dates are saved with the second try');
  },
};
