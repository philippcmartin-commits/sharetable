import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { PEOPLE } from '../demoData.ts';
import { panel, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

export const writing: Flow = {
  name: 'what somebody writes about a record or into it is never lost and never sent twice', records: 60,
  async run(stage) {
    const [first] = await stage.records();
    assert(first);
    // Being given a role has signed Ben out.
    await stage.site.ben.send('POST', '/session', { email: PEOPLE[1].email, password: PEOPLE[1].password });
    const page = await stage.signIn('ada', `${stage.projects}/${first.id}`);
    const place = `${stage.projectsApi}/records/${first.id}`;
    await refused(stage, page, first.id);
    await panel(page).getByRole('tab', { name: 'Comments' }).click();
    await whileItIsSent(page);
    await lostAnswer(stage, page, place);
    await whileSomeoneResolves(stage, page, place);
    await muted(stage, page, place);
  },
};
interface Comment { id: string; text: string | null }
const texts = async (stage: Stage, place: string): Promise<Comment[]> => (await stage.site.ada.send<{ comments: Comment[] }>('GET', `${place}/comments`)).comments;
/** Whether the browser would ask before it closes this page. */
export const isHeld = (page: Page): Promise<unknown> => page.evaluate('(() => { const event = new Event("beforeunload", { cancelable: true }); dispatchEvent(event); return event.defaultPrevented; })()');
const held = (page: Page, wanted: boolean, when: string): Promise<unknown> => until(() => isHeld(page), (now) => now === wanted, `${wanted ? 'The browser asks' : 'Nothing is asked'} ${when}`);

/** Finding 3: the server is there, but doesn't take it. */
async function refused(stage: Stage, page: Page, recordId: string): Promise<void> {
  const notes = panel(page).getByRole('textbox', { name: 'Notes' });
  await panel(page).getByRole('button', { name: 'Write in Notes' }).click();
  await held(page, false, 'before something is written');
  await page.route('**/records', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 422, json: { error: { code: 'invalidValue', message: 'This text is not possible here.' } } }) : route.continue()));
  await notes.fill('Written for an hour');
  await held(page, true, 'while something is written');
  await panel(page).getByRole('heading', { name: 'Notes' }).click();
  const kept = panel(page).getByRole('alert').filter({ hasText: 'Not saved: This text is not possible here.' });
  await kept.waitFor();
  await panel(page).getByText('Written for an hour').first().waitFor();
  await page.unroute('**/records');
  await kept.getByRole('button', { name: 'Try again' }).click();
  await kept.waitFor({ state: 'detached' });
  await until(async () => (await stage.site.ada.send<{ fields: Record<string, unknown> }>('GET', `${stage.projectsApi}/records/${recordId}`)).fields[stage.fieldId('Notes')], (now) => now === 'Written for an hour', 'The text is saved in the end');
  await held(page, false, 'after everything is saved');
}
/** Finding 15a. */
async function whileItIsSent(page: Page): Promise<void> {
  let go = (): void => {};
  const wait = new Promise<void>((resolve) => { go = resolve; });
  await page.route('**/comments', async (route) => { if (route.request().method() === 'POST') await wait; await route.continue(); });
  const field = panel(page).getByLabel('Write a comment');
  await field.fill('First part.');
  await page.keyboard.press('ControlOrMeta+Enter');
  await field.pressSequentially(' And more');
  go();
  await panel(page).getByRole('article').getByText('First part.').waitFor();
  await until(() => field.inputValue(), (now) => now.trim() === 'And more', 'What was typed while the comment was sent is still there');
  await page.unroute('**/comments');
  // Finding 25: the draft is there after a look somewhere else, and the browser asks before it is lost.
  await panel(page).getByRole('tab', { name: 'Fields' }).click();
  await held(page, true, 'with a comment that is not sent');
  await panel(page).getByRole('tab', { name: 'Comments' }).click();
  assert.equal((await field.inputValue()).trim(), 'And more');
  await field.fill('');
  await held(page, false, 'without a draft');
}
/** Finding 15b: the server has saved it, but nobody hears of it. */
async function lostAnswer(stage: Stage, page: Page, place: string): Promise<void> {
  await page.route('**/comments', async (route) => { if (route.request().method() === 'POST') { await route.fetch(); await route.abort(); } else await route.continue(); });
  const field = panel(page).getByLabel('Write a comment');
  await field.fill('Only once');
  await page.keyboard.press('ControlOrMeta+Enter');
  await panel(page).getByRole('alert').first().waitFor();
  await page.unroute('**/comments');
  await field.press('ControlOrMeta+Enter');
  await until(() => field.inputValue(), (now) => now === '', 'The second try works');
  assert.equal((await texts(stage, place)).filter(({ text }) => text === 'Only once').length, 1);
}
/** Finding 15c. */
async function whileSomeoneResolves(stage: Stage, page: Page, place: string): Promise<void> {
  const comment = (await texts(stage, place)).find(({ text }) => text === 'Only once');
  const thread = panel(page).getByRole('listitem').filter({ hasText: 'Only once' });
  await thread.getByRole('button', { name: 'More for this comment' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const field = panel(page).getByLabel('Change the comment');
  await field.fill('Only once, but better');
  await stage.site.ben.send('PUT', `${place}/comments/${comment?.id}/resolved`, { resolved: true });
  await panel(page).getByRole('button', { name: 'Open again' }).waitFor();
  assert.equal(await field.inputValue(), 'Only once, but better');
  await field.press('ControlOrMeta+Enter');
  await panel(page).getByText('Resolved by Ben Okoye').waitFor();
  await until(() => texts(stage, place), (all) => all.some(({ text }) => text === 'Only once, but better'), 'The change is saved');
}
/** Finding 26. */
async function muted(stage: Stage, page: Page, place: string): Promise<void> {
  const level = async (): Promise<string | null> => (await stage.site.ada.send<{ level: string | null }>('GET', `${place}/notifications`)).level;
  await stage.site.ada.send('PUT', `${place}/notifications`, { level: 'following' });
  const { user } = await stage.site.ada.send<{ user: { id: string } }>('GET', '/session');
  await stage.site.ben.send('POST', `${place}/comments`, { text: `@[${user.id}] look`, replyTo: null });
  await page.getByRole('button', { name: /^Notifications/ }).click();
  await page.getByRole('button', { name: 'Mute this record' }).first().click();
  await until(level, (now) => now === 'off', 'The record is muted');
  await page.getByRole('region', { name: 'Messages' }).getByRole('button', { name: 'Undo' }).click();
  await until(level, (now) => now === 'following', 'The level of before comes back');
}
