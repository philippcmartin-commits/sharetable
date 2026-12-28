import assert from 'node:assert/strict';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import type { ArrivalReport, MoveState, SnapshotSummary, WorkspaceSummary } from '../../../packages/shared/src/index.ts';
import { hasFocus, reach } from '../keyboard.ts';
import { fits, until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

const card = (page: Page, name: string | RegExp) => page.getByRole('group', { name });

export const snapshots: Flow = {
  name: 'a snapshot is taken, restored, stopped and deleted, and the report says what came along', records: 60,
  async run(stage) {
    const { site } = stage;
    const foreign: string[] = [];
    const page = await stage.signIn('ada', stage.projects);
    page.on('request', (request) => { if (!request.url().startsWith(site.url) && !/^(data|blob):/.test(request.url())) foreign.push(request.url()); });
    await byKeyboard(stage, page);
    await elsewhere(stage, page);
    await stopped(stage, page);
    await failed(stage, page);
    await longReport(stage, page);
    await withoutTheRight(stage);
    assert.deepEqual(foreign, [], 'Nothing is asked of another server');
  },
};

/** Take, change the base, restore, follow, open the new base, read the report, delete: without the mouse. */
async function byKeyboard(stage: Stage, page: Page): Promise<void> {
  const { ada, baseId } = stage.site;
  await reach(page, /^Snapshots$/);
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'No snapshots yet' }).waitFor();
  await reach(page, /^Take a snapshot$/);
  await page.keyboard.press('Enter');
  await page.getByRole('group', { name: /^Snapshot "/ }).getByText('Ready.').waitFor();
  const list = page.getByRole('region', { name: 'Kept snapshots' });
  await list.getByText(/^just now · By Ada Lund$/).waitFor();
  await list.getByText(/^2 tables · 100 records · /).waitFor();
  const [taken] = (await ada.send<{ snapshots: SnapshotSummary[] }>('GET', `/bases/${baseId}/snapshots`)).snapshots;
  assert(taken);

  const [first] = await stage.records();
  const title = stage.fieldId('Title');
  assert(first);
  await ada.send('PATCH', `${stage.projectsApi}/records`, { records: [{ id: first.id, fields: { [title]: 'Changed after it' } }] });

  await reach(page, /^Restore /);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /^Restore "/ });
  await dialog.getByText('Automations are switched off in the new one.').waitFor();
  assert.match(await dialog.getByLabel('Name of the new base').inputValue(), /^Productions \(\d{4}-\d\d-\d\d\)$/);
  await page.keyboard.type('Productions as before');
  await page.keyboard.press('Enter');
  const made = card(page, 'New base "Productions as before"');
  await hasFocus(page, /^New base "Productions as before"/);
  await made.getByText('Ready.').waitFor();
  await reach(page, /^What came along$/);
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'What came along' }).waitFor();
  await page.getByRole('row', { name: /^Records 100 100/ }).waitFor();
  await page.getByText(/^From ShareTable, as it was on /).waitFor();
  const copyId = new URL(page.url()).pathname.split('/')[1];
  assert.notEqual(copyId, baseId);
  const copy = await ada.send<{ tables: { id: string; name: string; fields: { id: string; name: string }[] }[] }>('GET', `/bases/${copyId}`);
  const projects = copy.tables.find(({ name }) => name === 'Projects');
  const { records } = await ada.send<{ records: { fields: Record<string, unknown> }[] }>('POST', `/bases/${copyId}/tables/${projects?.id}/records/query`, {});
  assert.equal(records[0]?.fields[projects?.fields.find(({ name }) => name === 'Title')?.id ?? ''], first.fields[title], 'The new base has the title from before the change');

  // The report is found later, too, and only where there is one.
  await page.getByRole('link', { name: 'Projects' }).click();
  await page.getByRole('button', { name: 'More about the base Productions as before' }).click();
  await page.getByRole('menuitem', { name: 'What came along' }).click();
  await page.getByRole('heading', { name: 'Counted on both sides' }).waitFor();
  await page.goto(`${stage.site.url}/${baseId}/snapshots`);
  await list.waitFor();
  await page.getByRole('button', { name: 'More about the base Productions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move to trash' }).waitFor();
  assert.equal(await page.getByRole('menuitem', { name: 'What came along' }).count(), 0);
  await page.keyboard.press('Escape');

  await reach(page, /^Delete .+/);
  await page.keyboard.press('Enter');
  await page.getByRole('dialog').getByText('This can’t be undone.').waitFor();
  await reach(page, /^Delete snapshot$/);
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'No snapshots yet' }).waitFor();
  await until(() => page.evaluate('document.activeElement?.id'), (id) => id === 'main', 'The focus is not lost');
}

const snapshotOf = async ({ site: { ada, baseId } }: Stage, name: string): Promise<string> => {
  const { id } = await ada.send<MoveState>('POST', `/bases/${baseId}/snapshots`, { name });
  return (await until(() => ada.send<MoveState>('GET', `/moves/${id}`), ({ status }) => status === 'ready', 'The snapshot is taken')).snapshotId ?? '';
};
const startRestore = async (page: Page, snapshot: string, name: string): Promise<void> => {
  await page.getByRole('button', { name: `Restore ${snapshot}`, exact: true }).click();
  await page.getByLabel('Name of the new base').fill(name);
  await page.getByRole('button', { name: 'Make the new base' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
};
/** Whoever has gone elsewhere is told, and after loading the page again nothing is forgotten. */
async function elsewhere(stage: Stage, page: Page): Promise<void> {
  await snapshotOf(stage, 'Kept');
  await page.goto(`${stage.site.url}/${stage.site.baseId}/snapshots`);
  // Whoever sees the end on the page gets no message. So the page hears of it only when somebody has gone elsewhere.
  const away = Promise.withResolvers<void>();
  await page.route('**/workspaces/*/moves', async (route) => { await away.promise; await route.continue(); });
  await startRestore(page, 'Kept', 'While I was away');
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByRole('region', { name: 'Kept snapshots' }).waitFor({ state: 'detached' });
  away.resolve();
  const message = page.getByRole('region', { name: 'Messages' });
  await message.getByText('New base "While I was away" is ready.').waitFor();
  await message.getByRole('button', { name: 'Open' }).click();
  await page.getByRole('button', { name: 'While I was away', exact: true }).waitFor();
  await page.unroute('**/workspaces/*/moves');

  await page.goto(`${stage.site.url}/${stage.site.baseId}/snapshots`);
  await startRestore(page, 'Kept', 'Loaded again');
  await page.reload();
  // It can be over before the page is there again. Then a message says so.
  await card(page, 'New base "Loaded again"').getByText('Ready.').or(message.getByText('New base "Loaded again" is ready.')).first().waitFor();
}
/** Several at once wait for each other, also those that were started in another browser. */
async function stopped(stage: Stage, page: Page): Promise<void> {
  const { ada, baseId, workspaceId } = stage.site;
  const { snapshots: [kept] } = await ada.send<{ snapshots: SnapshotSummary[] }>('GET', `/bases/${baseId}/snapshots`);
  const names = Array.from({ length: 14 }, (_, index) => `Queue ${index + 1}`);
  const queue: MoveState[] = [];
  for (const name of names) queue.push(await ada.send<MoveState>('POST', `/bases/${baseId}/snapshots/${kept?.id}/restore`, { name }));
  await page.goto(`${stage.site.url}/${baseId}/snapshots`);
  const last = card(page, 'New base "Queue 14"');
  await last.getByText('Waiting. Another one has to finish first').waitFor();
  await last.getByRole('button', { name: 'Stop' }).click();
  await last.getByText('Nothing of the new base was kept.').waitFor();
  for (const { id } of queue.slice(1)) await ada.send('POST', `/moves/${id}/stop`);
  await until(() => ada.send<{ moves: MoveState[] }>('GET', `/workspaces/${workspaceId}/moves`), ({ moves }) => moves.every(({ status }) => status !== 'waiting' && status !== 'running'), 'The queue is empty');
  const { workspaces } = await ada.send<{ workspaces: WorkspaceSummary[] }>('GET', '/workspaces');
  assert.equal(workspaces[0]?.bases.some(({ name }) => name === 'Queue 14'), false);
}
/** The disk has damaged the file. */
async function failed(stage: Stage, page: Page): Promise<void> {
  const folder = join(stage.site.data, 'snapshots');
  for (const file of readdirSync(folder)) writeFileSync(join(folder, file), 'no snapshot any more');
  await page.goto(`${stage.site.url}/${stage.site.baseId}/snapshots`);
  await startRestore(page, 'Kept', 'Never there');
  const broken = card(page, 'New base "Never there"');
  await broken.getByText('What the new base was to be made of can’t be read.').waitFor();
  await broken.getByText(/^Try once more, or take another snapshot\./).waitFor();
  // It stays until somebody closes it.
  await page.getByRole('link', { name: 'Clients' }).click();
  await page.getByRole('link', { name: 'Snapshots' }).click();
  await broken.getByRole('button', { name: 'Close' }).click();
  await broken.waitFor({ state: 'detached' });
  await page.reload();
  await page.getByRole('region', { name: 'Kept snapshots' }).waitFor();
  assert.equal(await broken.count(), 0);
}

const MARKUP = '<img src="https://elsewhere.example/a.png" onerror="document.title=1"> [here](https://elsewhere.example) **bold**';
/** As long as a report can be, with words that would be dangerous as anything but text, on a small and dark screen. */
async function longReport(stage: Stage, wide: Page): Promise<void> {
  const { ada, baseId, tables: { projects } } = stage.site;
  const [record] = await stage.records();
  const { workspaces } = await ada.send<{ workspaces: WorkspaceSummary[] }>('GET', '/workspaces');
  const copyId = workspaces[0]?.bases.find(({ name }) => name === 'Loaded again')?.id;
  const report = {
    from: { program: 'Another program', id: null, readAt: '2026-12-01T10:00:00.000Z' }, arrivedAt: '2026-12-01T10:05:00.000Z', counts: [{ what: 'records', there: 50_000, here: 49_990 }],
    compared: [{ tableId: projects.id, fieldId: projects.fieldIds[0], where: 'Projects / Total', records: 50, different: 3, rounded: 2, otherForm: 0, examples: [{ recordId: record?.id, there: MARKUP, here: '' }] }],
    secrets: ['mailKey'], more: 12,
    left: Array.from({ length: 10_000 }, (_, index) => ({ where: `Projects / Field ${index} ${'x'.repeat(index % 90)}`, what: index % 2 ? 'formula' : 'value', how: index % 3 ? 'missing' : 'changed', why: index % 5 ? `Reason ${index}` : MARKUP, count: 1, original: `${MARKUP} ${index}` })),
  } as unknown as ArrivalReport;
  const small = await wide.context().newPage();
  await small.setViewportSize({ width: 320, height: 640 });
  await small.emulateMedia({ colorScheme: 'dark' });
  await small.route('**/arrival', (route) => (route.request().resourceType() === 'document' ? route.continue() : route.fulfill({ json: report })));
  const asked: string[] = [];
  small.on('request', (request) => { asked.push(new URL(request.url()).host); });
  const began = Date.now();
  await small.goto(`${stage.site.url}/${copyId}/arrival`);
  await small.getByText('10,000 things').or(small.getByText(/things didn’t come along/)).first().waitFor();
  assert(Date.now() - began < 15_000, 'A long report is there in a moment');
  await small.getByText('12 more entries had no place in it.').waitFor();
  await fits(small);
  await small.getByText(/^3,333 formulas$/).click();
  await small.getByRole('heading', { name: '<img src=' }).first().waitFor();
  await until(() => small.evaluate("document.querySelectorAll('#main li').length"), (count) => Number(count) < 400, 'Only the first entries are drawn');
  await small.getByLabel('Find in this report').fill('reason 4321');
  await small.getByRole('button', { name: /^Show the original of Projects \/ Field 4321 / }).click();
  await small.getByRole('region', { name: /^Original of Projects \/ Field 4321 / }).getByText(`${MARKUP} 4321`).waitFor();
  await small.getByRole('button', { name: /^Copy the original/ }).click();
  assert.equal(await small.evaluate('navigator.clipboard.readText()'), `${MARKUP} 4321`);
  assert.equal(await small.locator('#main img, #main strong, #main a[href*=elsewhere]').count(), 0);
  assert.deepEqual([...new Set(asked)], [new URL(stage.site.url).host]);
  await fits(small);
  for (const scheme of ['dark', 'light'] as const) {
    await small.emulateMedia({ colorScheme: scheme });
    await small.goto(`${stage.site.url}/${baseId}/snapshots`);
    await small.getByRole('button', { name: 'Restore Kept' }).click();
    await small.getByRole('dialog').waitFor();
    await fits(small);
    await small.getByRole('button', { name: 'Cancel' }).click();
    await fits(small);
  }
  await small.close();
}
/** Ben is an editor of the base and manages no access. */
async function withoutTheRight(stage: Stage): Promise<void> {
  const page = await stage.signIn('ben', stage.projects);
  await page.getByRole('link', { name: 'Trash' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Snapshots' }).count(), 0);
  const asked: string[] = [];
  page.on('request', (request) => { asked.push(new URL(request.url()).pathname); });
  for (const part of ['snapshots', 'arrival']) {
    await page.goto(`${stage.site.url}/${stage.site.baseId}/${part}`);
    await page.getByRole('heading', { name: 'This isn’t open to you' }).waitFor();
  }
  assert.deepEqual(asked.filter((path) => /^\/api\/.*(snapshots|arrival|moves)/.test(path)), [], 'Nothing is asked that would be refused');
}
