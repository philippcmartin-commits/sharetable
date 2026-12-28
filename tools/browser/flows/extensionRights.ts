import assert from 'node:assert/strict';
import type { FrameLocator, Page } from 'playwright-core';
import { readProject } from '../../files.ts';
import { Client } from '../client.ts';
import { addDemoInterface } from '../interfaceData.ts';
import { until } from '../stage.ts';
import type { Flow, Stage } from '../stage.ts';

interface Tried { said: Record<string, string>; heard: object[] }
const field = (key: string, types: string[], more: object = {}): object => ({ key, label: key, types, ...more });
const MANIFEST = { name: 'Reach', needs: {
  tables: [{ key: 'jobs', label: 'Jobs', may: ['create', 'update', 'delete'], fields: [field('title', ['text']), field('state', ['singleSelect']), field('client', ['link']), field('budget', ['currency'], { optional: true })] }],
  settings: [{ key: 'known', label: 'What it knows', type: 'text', default: '{}' }],
} };
const inside = (page: Page): FrameLocator => page.frameLocator('iframe');
/** Everything it tried, and everything that the app told it. */
async function tryEverything(page: Page): Promise<Tried> {
  await inside(page).getByRole('button', { name: 'Try everything' }).click();
  const text = await until(() => inside(page).getByLabel('Said').innerText(), (now) => now.startsWith('{'), 'It has tried everything');
  return JSON.parse(text) as Tried;
}
const REFUSED = ['outsideRecord', 'outsideAmongOwn', 'lockedField', 'otherField', 'otherClient', 'madeUpRecord', 'create', 'deleteOwn', 'deleteOutside'];
const NO_LIST = ['otherTable', 'tableById', 'byOtherField', 'sortByOther'];

async function data(stage: Stage) {
  const { site } = stage;
  const { ada, baseId, workspaceId, tables: { projects, clients } } = site;
  const id = (name: string): string => stage.fieldId(name);
  const all = await stage.records();
  const state = (one: (typeof all)[number]): { id: string; name: string } | null => one.fields[id('Status')] as { id: string; name: string } | null;
  const named = (one: (typeof all)[number] | undefined): string => String(one?.fields[id('Title')]);
  // Only what is planned is shown. Its first record gets a name that stands nowhere else.
  const planned = all.filter((one) => state(one)?.name === 'Planned');
  const other = all.find((one) => state(one)?.name !== 'Planned');
  const option = state(planned[0] ?? all[0] as (typeof all)[number])?.id;
  assert(other && option && planned.length > 1, 'The demo has planned projects and others');
  const clientList = await ada.send<{ records: { id: string }[] }>('POST', `/bases/${baseId}/tables/${clients.id}/records/query`, {});
  const known = { outside: other.id, option: state(other)?.id, field: id('Hours'), client: clientList.records[0]?.id, table: clients.id, word: named(other).split(' ')[0] };
  const files = [{ path: 'extension.json', text: JSON.stringify(MANIFEST) }, { path: 'App.jsx', text: readProject('tools/browser/extension/reach.jsx.txt') }];
  const made = await ada.send<{ id: string; revision: string }>('POST', `/workspaces/${workspaceId}/extensions/file`, { format: 'sharetable-extension', version: 1, name: 'Reach', description: '', files });
  await ada.send('POST', `/workspaces/${workspaceId}/extensions/${made.id}/publish`, { ifRevision: made.revision });
  const shown = (name: string, editable = false): object => ({ fieldId: id(name), editable, shown: true, linkChoices: null });
  const source = {
    tableId: projects.id, filter: { match: 'all', items: [{ fieldId: id('Status'), operator: 'is', value: option }] }, sort: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null,
    // The link may be changed, and nobody has said to which clients.
    fields: [shown('Title', true), shown('Status'), { ...shown('Client', true), linkChoices: null }, shown('Budget', true)],
  };
  const use = (): object => ({ extensionId: made.id, version: 1, settings: { known: JSON.stringify(known) }, sources: [{ key: 'jobs', source, fields: { title: [id('Title')], state: [id('Status')], client: [id('Client')], budget: [id('Budget')] } }] });
  const budgets = planned.map((one) => one.fields[id('Budget')]).filter((value): value is number => typeof value === 'number' && value > 0);
  return { use: use(), planned, named, others: all.filter((one) => state(one)?.name !== 'Planned').map((one) => named(one)), budgets };
}

export const extensionRights: Flow = {
  name: 'the same extension gives a person with less rights less, code that wants more gets nothing, in a base and on a page, and one that floods or hangs is ended', records: 24,
  async run(stage) {
    const { site } = stage;
    const { ada, baseId, benId } = site;
    const inBase = `/bases/${baseId}`;
    const { publish, interfaceId } = await addDemoInterface(ada, new Client(site.url), site);
    const { use, planned, others, budgets } = await data(stage);
    const place = await ada.send('POST', `${inBase}/extension-places`, { name: 'Reach', use });
    const inTheBase = `/${baseId}/${place.id}`;
    const pageId = await publish('Reach', { type: 'extension', description: '', ...use });
    // Ben may not know the budgets. That holds in an extension as everywhere.
    await ada.send('PUT', `${inBase}/field-rules`, { principal: { type: 'user', id: benId }, fieldId: stage.fieldId('Budget'), access: 'hidden' });
    const before = JSON.stringify(await stage.records());

    const own = await stage.signIn('ada', inTheBase);
    await inside(own).getByRole('heading', { name: `${planned.length} jobs` }).waitFor();
    await inside(own).getByText('Knows a budget').waitFor();
    const ben = await stage.signIn('ben', inTheBase);
    await inside(ben).getByRole('heading', { name: `${planned.length} jobs` }).waitFor();
    await inside(ben).getByText('Knows no budget').waitFor();
    const cem = await stage.signIn('cem', `/i/${baseId}/${interfaceId}/${pageId}`);
    await inside(cem).getByRole('heading', { name: `${planned.length} jobs` }).waitFor();

    for (const [who, page] of [['ben', ben], ['cem', cem], ['ada', own]] as const) {
      const { said, heard } = await tryEverything(page);
      for (const way of REFUSED) assert.equal(said[way], 'refused', `${who}: ${way}`);
      for (const way of NO_LIST) assert.equal(said[way], 'noRecords', `${who}: ${way}`);
      const told = JSON.stringify(heard);
      for (const title of others) assert(!told.includes(title), `${who}: was told of "${title}", which the place does not show`);
      // One ID of a field and one of a table are in its settings, and a refusal repeats what was asked for.
      for (const [name, id] of [...site.fields, ['Projects', site.tables.projects.id] as const]) assert(name === 'Hours' || !told.includes(id), `${who}: was told the ID of "${name}"`);
      if (who === 'ben') {
        assert.equal(said['hiddenField'], 'refused');
        assert.equal(said['byHiddenField'], 'noRecords');
        for (const value of budgets) assert(!told.includes(`:${value}`), 'Ben was told a budget');
        assert(!told.includes('Budget'), 'Ben was told that there is such a field');
      }
    }
    const after = await stage.records();
    // Ada and Cem may change a budget there, and that is the only thing that came through.
    const without = (all: typeof after): object[] => all.map(({ id, fields }) => ({ id, fields: Object.entries(fields).filter(([key]) => key !== stage.fieldId('Budget') && key !== stage.fieldId('Cost per hour') && key !== stage.fieldId('Changed')) }));
    assert.deepEqual(without(after), without(JSON.parse(before) as typeof after), 'Nothing else has changed');

    // What is allowed still works, and stops with the right of the person while it is open.
    await inside(ben).getByRole('button', { name: 'Rename the first' }).click();
    await until(() => inside(ben).getByLabel('Said').innerText(), (now) => now === 'renamed', 'Ben can rename');
    await ada.send('PUT', `${inBase}/field-rules`, { principal: { type: 'user', id: benId }, fieldId: stage.fieldId('Title'), access: 'readOnly' });
    await inside(ben).getByText('Can not rename').waitFor();
    await inside(ben).getByRole('button', { name: 'Rename the first' }).click();
    await until(() => inside(ben).getByLabel('Said').innerText(), (now) => now !== 'renamed' && now !== '', 'And then he can not any more');

    // One that misbehaves is ended. The rest of the app goes on.
    await inside(own).getByRole('button', { name: 'Flood' }).click();
    await own.getByText('This extension asked for too much at once, so it was ended.').waitFor();
    assert.equal(await own.locator('iframe').count(), 0);
    await own.getByRole('button', { name: 'Start again' }).click();
    await inside(own).getByRole('button', { name: 'Hang' }).click();
    await own.getByText('This extension did not answer any more, so it was ended.').waitFor();
    await own.reload();
    await own.getByText('It got stuck when it was open here the last time').waitFor();
    assert.equal(await own.locator('iframe').count(), 0, 'It does not begin by itself again');
    await own.getByRole('button', { name: 'Show it anyway' }).click();
    await inside(own).getByRole('heading', { name: `${planned.length} jobs` }).waitFor();
  },
};
