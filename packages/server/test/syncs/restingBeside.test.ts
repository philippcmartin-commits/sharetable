import type { Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** Max keeps two syncs between the same two bases, each from a table of its own. Then one of the two tables is closed for him, so its sync rests. The other one goes on. */
let h: House;
let max: Id<'user'>;
let first: Copy;
let second: Copy;
let secret: Id<'field'>;
let row: Id<'record'>;
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
const retype = (tableId: string, fieldId: string, field: object) => h.work.must('ada', 'PATCH', `${h.tableOf(h.work.base, tableId)}/fields/${fieldId}`, { field, acceptLoss: true });

beforeAll(async () => {
  h = await house();
  const { work } = h;
  max = await work.person('max', 'owner');
  const { id: role } = await work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL });
  for (const base of [work.base, h.clients]) await h.grant(max, base, role);
  await work.signIn('max');
  secret = await h.field(work.base, work.log, { name: 'Margin', type: 'number', options: { precision: 2 } });
  await work.add(work.tasks, { [work.name]: 'Poster', [work.hours]: 1 });
  row = await work.add(work.log, { [work.entry]: 'Printed', [secret]: 40 });
  first = await h.sync([work.name, work.hours], { who: 'max' });
  second = await h.sync([work.entry, secret], { who: 'max', from: work.log });
  await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: work.log }, role: 'none' });
  await work.signIn('max');
  work.running.parts.syncs.tick();
  await h.settled();
});

describe('a sync that rests because its keeper lost a right', () => {
  it('brings nothing more, also when a sync beside it follows a change of its own table', async () => {
    const { work } = h;
    expect(await h.view(second.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    expect(await h.view(first.id)).toMatchObject({ state: 'on' });
    const margins = () => h.column(h.clients, second.tableId, second.of(secret));
    await work.change(row, { [secret]: 77 }, 'ada', work.log);
    await h.settled();
    expect(await margins()).toEqual([40]);
    // The owner of the source works on: this field gets another type, and so does one of the table whose sync is on.
    await retype(work.log, secret, { type: 'text', options: {} });
    await h.settled();
    expect(await margins()).toEqual([40]);
    await retype(work.tasks, work.hours, { type: 'text', options: {} });
    await h.settled();
    expect(await h.view(second.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    expect(await margins()).toEqual([40]);
  });
  it('nor when the one beside it is changed, or another one is made beside it', async () => {
    const { work } = h;
    const margins = () => h.column(h.clients, second.tableId, second.of(secret));
    await work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${first.id}`, { fields: [{ fieldId: work.name }, { fieldId: work.hours }, { fieldId: work.notes }] });
    await h.settled();
    expect(await margins()).toEqual([40]);
    await h.sync([work.name], { who: 'max' });
    expect(await margins()).toEqual([40]);
    expect(await h.view(second.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
  });
  it('gets nothing by being changed itself while it rests', async () => {
    await h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${second.id}`, { mayDelete: true });
    await h.settled();
    expect(await h.column(h.clients, second.tableId, second.of(secret))).toEqual([40]);
  });
  it('follows the source once somebody lets it go on', async () => {
    await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${second.id}/takeOver`);
    await h.settled();
    expect(await h.view(second.id)).toMatchObject({ state: 'on' });
    expect(await h.column(h.clients, second.tableId, second.of(secret))).toEqual(['77.00']);
  });
});

describe('a right that was taken away a moment ago', () => {
  /** Nobody has told the syncs of it yet: no round, no tick. */
  const closed = async () => {
    const own = await house();
    const { work } = own;
    const keeper = await work.person('max', 'owner');
    const { id: role } = await work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL });
    for (const base of [work.base, own.clients]) await own.grant(keeper, base, role);
    await work.signIn('max');
    const link = await own.field(work.base, work.tasks, { name: 'About', type: 'link', options: { tableId: work.log, withReverse: true } });
    const margin = await own.field(work.base, work.log, { name: 'Margin', type: 'number', options: { precision: 2 } });
    const entry = await work.add(work.log, { [work.entry]: 'Printed', [margin]: 40 });
    await work.add(work.tasks, { [work.name]: 'Poster', [link]: [entry] });
    const open = await own.sync([work.name], { who: 'max' });
    const shut = await own.sync([work.entry, margin], { who: 'max', from: work.log });
    // The sync that is on rests for a moment, so that the change of the type is not noticed by it.
    for (const one of [open, shut]) await work.must('ada', 'POST', `${own.syncsOf(own.clients)}/${one.id}/pause`);
    await work.change(entry, { [margin]: 77 }, 'ada', work.log);
    await work.must('ada', 'PATCH', `${own.tableOf(work.base, work.log)}/fields/${margin}`, { field: { type: 'text', options: {} }, acceptLoss: true });
    await own.settled();
    await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: keeper }, scope: { level: 'table', id: work.log }, role: 'none' });
    await work.signIn('max');
    work.db.exec("UPDATE syncs SET state = 'on', reason = NULL");
    return { own, open, shut, link, margins: () => own.column(own.clients, shut.tableId, shut.of(margin)) };
  };
  it('counts when the sync beside is changed', async () => {
    const { own, open, shut, margins } = await closed();
    await own.work.must('ada', 'PATCH', `${own.syncsOf(own.clients)}/${open.id}`, { mayDelete: true });
    expect(await own.view(shut.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    await own.settled();
    expect(await margins()).toEqual([40]);
  });
  it('counts when the sync beside follows a change of its own table', async () => {
    const { own, open, shut, margins } = await closed();
    const { work } = own;
    await work.must('ada', 'PATCH', `${own.tableOf(work.base, work.tasks)}/fields/${work.name}`, { field: { type: 'longText', options: {} } });
    await own.settled();
    expect([(await own.view(open.id)).state, await own.view(shut.id)]).toMatchObject(['on', { state: 'paused', reason: 'keeper' }]);
    expect(await margins()).toEqual([40]);
    expect((await own.log(shut.id)).filter(({ kind }) => kind === 'followed')).toEqual([]);
  });
  it('counts when another one is made beside it, and no link leads into its copy any more', async () => {
    const { own, shut, link, margins } = await closed();
    const { work } = own;
    await refused(work.send('max', 'POST', own.syncsOf(own.clients), { sourceTableId: work.tasks, fields: [{ fieldId: work.name }, { fieldId: link }] }), 'notAllowed', /to see every chosen field/);
    await own.sync([work.name], { who: 'max' });
    expect(await own.view(shut.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    expect(await margins()).toEqual([40]);
  });
});

describe('a sync that rests beside one that works, with links between them', () => {
  let own: House;
  let firms: { id: Id<'table'>; fields: Id<'field'>[] };
  let link: string;
  let reverse: string;
  let [tasks, companies]: Copy[] = [];
  const ids = new Map<string, Id<'record'>>();
  const names = (cell: unknown): string[] => ((cell ?? []) as { name: string }[]).map(({ name }) => name).sort();
  const linksOf = async (base: string, tableId: string, fieldId: string): Promise<string[][]> => (await own.column(base, tableId, fieldId)).map(names);
  const turn = (what: 'pause' | 'resume') => own.work.must('ada', 'POST', `${own.syncsOf(own.clients)}/${companies!.id}/${what}`);
  beforeAll(async () => {
    own = await house();
    const { work } = own;
    firms = await own.table(work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
    link = await own.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms.id, withReverse: true } });
    reverse = String(work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(firms.id)?.['id']);
    for (const firm of ['Birch', 'Fir']) ids.set(firm, await work.add(firms.id, { [firms.fields[0]!]: firm }));
    ids.set('Poster', await work.add(work.tasks, { [work.name]: 'Poster', [link]: [ids.get('Birch')] }));
    // The end in the copy of the firms doesn't go back, and its sync is the older one, so its turn comes first.
    companies = await own.sync([firms.fields[0]!, reverse], { from: firms.id });
    tasks = await own.sync([work.name, link], { back: [link] });
  });

  it('a link that is taken away at one end goes to the source, although the other end does not go back', async () => {
    const [row] = await own.rows(own.clients, tasks!.tableId);
    await own.change(own.clients, tasks!.tableId, row!.id, { [tasks!.of(link)]: [] });
    await own.settled();
    expect(await linksOf(own.work.base, own.work.tasks, link)).toEqual([[]]);
    expect(await linksOf(own.clients, tasks!.tableId, tasks!.of(link))).toEqual([[]]);
    await own.work.change(ids.get('Poster')!, { [link]: [ids.get('Birch')] });
    await own.settled();
    expect(await linksOf(own.clients, tasks!.tableId, tasks!.of(link))).toEqual([['Birch']]);
  });
  it('gets no new links through the other end, and all of them when it goes on', async () => {
    await turn('pause');
    await own.work.change(ids.get('Poster')!, { [link]: [ids.get('Birch'), ids.get('Fir')], [own.work.name]: 'Poster 2' });
    await own.settled();
    expect(await linksOf(own.clients, companies!.tableId, companies!.of(reverse))).toEqual([['Poster 2'], []]);
    await turn('resume');
    await own.settled();
    expect(await linksOf(own.clients, companies!.tableId, companies!.of(reverse))).toEqual([['Poster 2'], ['Poster 2']]);
    // Both know that they are equal, so a change of one side is no conflict.
    const [row] = await own.rows(own.clients, tasks!.tableId);
    await own.change(own.clients, tasks!.tableId, row!.id, { [tasks!.of(link)]: [] });
    await own.settled();
    expect(await linksOf(own.work.base, own.work.tasks, link)).toEqual([[]]);
    expect((await own.log(tasks!.id)).filter(({ kind }) => kind === 'conflict')).toEqual([]);
  });
  it('takes the links of the source when both ends were changed meanwhile', async () => {
    const { work } = own;
    await work.change(ids.get('Poster')!, { [link]: [ids.get('Birch')] });
    await own.settled();
    await turn('pause');
    await work.change(ids.get('Poster')!, { [link]: [] });
    await own.settled();
    const [row] = await own.rows(own.clients, tasks!.tableId);
    const fir = (await own.rows(own.clients, companies!.tableId))[1]!.id;
    await own.change(own.clients, tasks!.tableId, row!.id, { [tasks!.of(link)]: [fir] });
    await own.settled();
    expect([await linksOf(work.base, work.tasks, link), await linksOf(own.clients, tasks!.tableId, tasks!.of(link))]).toEqual([[[]], [['Fir']]]);
    await turn('resume');
    await own.settled();
    expect([await linksOf(work.base, work.tasks, link), await linksOf(own.clients, tasks!.tableId, tasks!.of(link))]).toEqual([[[]], [[]]]);
  });
  it('is no place that a new link leads to, until it goes on', async () => {
    const { work } = own;
    await work.change(ids.get('Poster')!, { [link]: [ids.get('Birch')] });
    await own.settled();
    await turn('pause');
    const other = await own.sync([work.name, link]);
    expect(await own.column(own.clients, other.tableId, other.of(link))).toEqual(['Birch']);
    // A second copy of the same firms, while the first one rests: links that lead to the first stay there.
    const second = await own.sync([firms.fields[0]!, reverse], { from: firms.id });
    const targets = () => work.db.prepare("SELECT json_extract(options, '$.tableId') AS id, json_extract(options, '$.reverseFieldId') AS other FROM fields WHERE id = ?").get(tasks!.of(link));
    expect(targets()).toEqual({ id: companies!.tableId, other: companies!.of(reverse) });
    await turn('resume');
    await own.settled();
    expect(targets()).toEqual({ id: companies!.tableId, other: companies!.of(reverse) });
    for (const one of [other, second]) await work.must('ada', 'DELETE', `${own.syncsOf(own.clients)}/${one.id}`);
  });
  it('keeps the links that lead to it, although a second copy of its source has the other end', async () => {
    const { work } = own;
    const { id, fields: [shop] } = await own.table(work.base, 'Shops', [{ name: 'Shop', type: 'text', options: {} }]);
    const to = await own.field(work.base, work.log, { name: 'Shop', type: 'link', options: { tableId: id, withReverse: true } });
    const back = String(work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(id)?.['id']);
    await work.add(work.log, { [work.entry]: 'Sold', [to]: [await work.add(id, { [shop!]: 'Corner' })] });
    const first = await own.sync([shop!], { from: id });
    const log = await own.sync([work.entry, to], { from: work.log });
    await work.must('ada', 'POST', `${own.syncsOf(own.clients)}/${first.id}/pause`);
    await own.sync([shop!, back], { from: id });
    expect(work.db.prepare("SELECT json_extract(options, '$.tableId') AS id, json_extract(options, '$.reverseFieldId') AS other FROM fields WHERE id = ?").get(log.of(to))).toEqual({ id: first.tableId, other: null });
    expect(await linksOf(own.clients, log.tableId, log.of(to))).toEqual([['Corner']]);
    await work.must('ada', 'DELETE', own.tableOf(work.base, id));
    await own.settled();
  });
  it('keeps its links when the other end becomes a text, until it goes on', async () => {
    const { work } = own;
    await work.change(ids.get('Poster')!, { [link]: [ids.get('Birch')] });
    await own.settled();
    await turn('pause');
    await work.must('ada', 'PATCH', `${own.tableOf(work.base, work.tasks)}/fields/${link}`, { field: { type: 'text', options: {} }, acceptLoss: true });
    await own.settled();
    expect(await own.column(own.clients, tasks!.tableId, tasks!.of(link))).toEqual(['Birch']);
    expect(await linksOf(own.clients, companies!.tableId, companies!.of(reverse))).toEqual([['Poster 2'], []]);
    await turn('resume');
    await own.settled();
    expect(await own.column(own.clients, companies!.tableId, companies!.of(reverse))).toEqual(['Poster 2', null]);
    expect(work.db.prepare('SELECT count(*) AS n FROM links WHERE link_field_id IN (?, ?)').get(tasks!.of(link), companies!.of(reverse))).toEqual({ n: 0 });
  });
  it('keeps its fields while its source is in the trash', async () => {
    const { work } = own;
    await work.must('ada', 'DELETE', own.tableOf(work.base, firms.id));
    await own.settled();
    await work.must('ada', 'PATCH', `${own.tableOf(work.base, work.tasks)}/fields/${work.name}`, { field: { type: 'longText', options: {} } });
    await own.settled();
    expect(await own.view(companies!.id)).toMatchObject({ state: 'paused', reason: 'sourceGone' });
    expect((await own.view(companies!.id)).fields).toHaveLength(2);
  });
});
