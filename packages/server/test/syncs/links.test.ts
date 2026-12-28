import type { Id, TableDescription } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let clientsTable: Id<'table'>;
let clientName: string;
let link: string;
let reverse: string;
let tasks: Copy;
let firms: Copy;
const linked = (row: { fields: Record<string, unknown> } | undefined, field: string): string[] => ((row?.fields[field] ?? []) as { name: string }[]).map((one) => one.name).sort();
const row = async (base: string, table: string, nameField: string, title: string) => (await h.rows(base, table)).find((one) => one.fields[nameField] === title)!;
const describedTable = async (base: string, table: string): Promise<TableDescription> => (await h.work.must('ada', 'GET', `/bases/${base}`)).tables.find((one: TableDescription) => one.id === table);

beforeAll(async () => {
  h = await house();
  const { work } = h;
  const made = await h.table(work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }, { name: 'City', type: 'text', options: {} }]);
  [clientsTable, clientName] = [made.id, made.fields[0]!];
  link = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: clientsTable, withReverse: true } });
  reverse = String(work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(clientsTable)?.['id']);
  const [birch, fir] = [await work.add(clientsTable, { [clientName]: 'Birch' }), await work.add(clientsTable, { [clientName]: 'Fir' })];
  await work.add(work.tasks, { [work.name]: 'Poster', [link]: [birch] });
  await work.add(work.tasks, { [work.name]: 'Flyer', [link]: [birch, fir] });
});

describe('links in a copy', () => {
  it('are the names as text as long as the linked table is not synced, and follow a new name', async () => {
    tasks = await h.sync([h.work.name, link], { back: [h.work.name, link] });
    const field = (await describedTable(h.clients, tasks.tableId)).fields.find(({ id }) => id === tasks.of(link))!;
    expect(field).toMatchObject({ type: 'longText', access: 'readOnly' });
    expect(await h.column(h.clients, tasks.tableId, tasks.of(link))).toEqual(['Birch', 'Birch, Fir']);
    await h.work.change((await row(h.work.base, clientsTable, clientName, 'Fir')).id, { [clientName]: 'Fir & Co' }, 'ada', clientsTable);
    await h.settled();
    expect(await h.column(h.clients, tasks.tableId, tasks.of(link))).toEqual(['Birch', 'Birch, Fir & Co']);
  });
  it('become links once the linked table is synced too, and both ends belong together', async () => {
    firms = await h.sync([clientName, reverse], { from: clientsTable, back: [clientName, reverse] });
    const [to, from] = [firms.of(reverse), tasks.of(link)];
    expect((await describedTable(h.clients, tasks.tableId)).fields.find(({ id }) => id === from)).toMatchObject({ type: 'link', access: 'editable', options: { tableId: firms.tableId, reverseFieldId: to } });
    expect(linked(await row(h.clients, tasks.tableId, tasks.of(h.work.name), 'Flyer'), from)).toEqual(['Birch', 'Fir & Co']);
    expect(linked(await row(h.clients, firms.tableId, firms.of(clientName), 'Birch'), to)).toEqual(['Flyer', 'Poster']);
  });
  it('go back to the source from both ends', async () => {
    const [poster, fir] = [await row(h.clients, tasks.tableId, tasks.of(h.work.name), 'Poster'), await row(h.clients, firms.tableId, firms.of(clientName), 'Fir & Co')];
    await h.change(h.clients, tasks.tableId, poster.id, { [tasks.of(link)]: [fir.id] });
    await h.settled();
    expect(linked(await row(h.work.base, h.work.tasks, h.work.name, 'Poster'), link)).toEqual(['Fir & Co']);
    await h.change(h.clients, firms.tableId, fir.id, { [firms.of(reverse)]: [] });
    await h.settled();
    expect(linked(await row(h.work.base, h.work.tasks, h.work.name, 'Poster'), link)).toEqual([]);
    expect(linked(await row(h.work.base, h.work.tasks, h.work.name, 'Flyer'), link)).toEqual(['Birch']);
  });
  it('come with a new record on either side', async () => {
    const { work } = h;
    const elm = await work.add(clientsTable, { [clientName]: 'Elm' });
    await work.add(work.tasks, { [work.name]: 'Sign', [link]: [elm] });
    await h.settled();
    expect(linked(await row(h.clients, tasks.tableId, tasks.of(work.name), 'Sign'), tasks.of(link))).toEqual(['Elm']);
  });
  it('never lead to a record that is not in the sync, and keep it in the source', async () => {
    const { work } = h;
    const city = String(work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND name = 'City'").get(clientsTable)?.['id']);
    const at = `${h.syncsOf(h.clients)}/${firms.id}`;
    await work.must('ada', 'PATCH', at, { conditions: { match: 'all', items: [{ fieldId: city, operator: 'isEmpty' }] } });
    const secret = await work.add(clientsTable, { [clientName]: 'Secret Ltd', [city]: 'Nowhere' });
    const flyer = await row(work.base, work.tasks, work.name, 'Flyer');
    const birch = await row(work.base, clientsTable, clientName, 'Birch');
    await work.change(flyer.id, { [link]: [birch.id, secret] });
    await h.settled();
    const copy = await row(h.clients, tasks.tableId, tasks.of(work.name), 'Flyer');
    expect(linked(copy, tasks.of(link))).toEqual(['Birch']);
    // The people of the copy can't take away what they don't know of.
    await h.change(h.clients, tasks.tableId, copy.id, { [tasks.of(link)]: [] });
    await h.settled();
    expect(linked(await row(work.base, work.tasks, work.name, 'Flyer'), link)).toEqual(['Secret Ltd']);
    // Not even in the text of the whole database of that base.
    const cells = JSON.stringify(work.db.prepare('SELECT r.cells FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ?').all(h.clients));
    expect(cells).not.toContain('Secret');
    // It appears with the first round after it matches.
    await work.change(secret, { [city]: null }, 'ada', clientsTable);
    await h.settled();
    expect(linked(await row(h.clients, tasks.tableId, tasks.of(work.name), 'Flyer'), tasks.of(link))).toEqual(['Secret Ltd']);
  });
  it('stay read-only where they do not go back, whichever end is edited', async () => {
    const { work } = h;
    const [at, all] = [`${h.syncsOf(h.clients)}/${tasks.id}`, `${h.syncsOf(h.clients)}/${firms.id}`];
    await work.must('ada', 'PATCH', at, { fields: [{ fieldId: work.name }, { fieldId: link }] });
    await work.must('ada', 'PATCH', all, { fields: [{ fieldId: clientName }, { fieldId: reverse }] });
    await h.settled();
    const [task, firm] = [await row(h.clients, tasks.tableId, tasks.of(work.name), 'Sign'), await row(h.clients, firms.tableId, firms.of(clientName), 'Birch')];
    await refused(work.send('ada', 'PATCH', `${h.tableOf(h.clients, tasks.tableId)}/records`, { records: [{ id: task.id, fields: { [tasks.of(link)]: [firm.id] } }] }), 'notAllowed');
    await refused(work.send('ada', 'PATCH', `${h.tableOf(h.clients, firms.tableId)}/records`, { records: [{ id: firm.id, fields: { [firms.of(reverse)]: [task.id] } }] }), 'notAllowed');
    // The sync itself still can.
    await work.change((await row(work.base, work.tasks, work.name, 'Sign')).id, { [link]: [(await row(work.base, clientsTable, clientName, 'Birch')).id] });
    await h.settled();
    expect(linked(await row(h.clients, tasks.tableId, tasks.of(work.name), 'Sign'), tasks.of(link))).toEqual(['Birch']);
  });
  it('become ordinary ones when the sync of the linked table ends', async () => {
    await h.work.must('ada', 'DELETE', `${h.syncsOf(h.clients)}/${firms.id}`);
    await h.settled();
    expect(() => tasks.of('fldNothing')).toThrow();
    const field = (await describedTable(h.clients, tasks.tableId)).fields.find(({ id }) => id === tasks.of(link))!;
    expect(field).toMatchObject({ type: 'link', access: 'editable' });
    expect((await h.log(tasks.id)).map(({ kind }) => kind)).toContain('released');
    expect((await h.view(tasks.id)).fields).toHaveLength(1);
  });
});

describe('a link of the source that leads to another table from now on', () => {
  const names = (cells: unknown[]) => cells.map((cell) => (Array.isArray(cell) ? cell.map((one: { name: string }) => one.name) : cell));
  const start = async () => {
    const h = await house();
    const { work } = h;
    const table = async (name: string) => {
      const { id, fields: [first] } = await h.table(work.base, name, [{ name: 'Name', type: 'text', options: {} }]);
      return { id, name: first!, record: await work.add(id, { [first!]: `One of ${name}` }) };
    };
    const [firms, people] = [await table('Firms'), await table('People')];
    const link = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms.id, withReverse: true } });
    const reverse = String(work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(firms.id)?.['id']);
    const task = await work.add(work.tasks, { [work.name]: 'Poster', [link]: [firms.record] });
    const copyOfFirms = await h.sync([firms.name, reverse], { from: firms.id });
    const tasks = await h.sync([work.name, link]);
    expect(names(await h.column(h.clients, tasks.tableId, tasks.of(link)))).toEqual([['One of Firms']]);
    return {
      h, people, tasks, copyOfFirms, reverse,
      shown: async () => names(await h.column(h.clients, tasks.tableId, tasks.of(link))),
      turn: async () => {
        await work.must('ada', 'PATCH', `${h.tableOf(work.base, work.tasks)}/fields/${link}`, { field: { type: 'link', options: { tableId: people.id } }, acceptLoss: true });
        await work.change(task, { [link]: [people.record] });
        await h.settled();
      },
      /** Rows of links in both bases together. */
      links: () => work.db.prepare('SELECT count(*) AS n FROM links').get(),
    };
  };
  it('leads to the copy of that table', async () => {
    const { h, people, tasks, shown, turn, links } = await start();
    const other = await h.sync([people.name], { from: people.id });
    await turn();
    expect(await shown()).toEqual([['One of People']]);
    expect((await h.rows(h.clients, other.tableId)).length).toBe(1);
    expect(links()).toEqual({ n: 2 });
    expect(await h.view(tasks.id)).toMatchObject({ state: 'on', progress: null });
  });
  it('becomes names if that table has no copy', async () => {
    const { h, copyOfFirms, reverse, shown, turn, links } = await start();
    await turn();
    expect(await shown()).toEqual(['One of People']);
    // Its other end has become a text in the source, and so it does here.
    expect(await h.column(h.clients, copyOfFirms.tableId, copyOfFirms.of(reverse))).toEqual(['Poster']);
    expect(links()).toEqual({ n: 1 });
  });
});
