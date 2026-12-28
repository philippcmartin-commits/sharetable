import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../../automationApi/office.ts';
import { house } from '../house.ts';
import type { Copy, House } from '../house.ts';

/** Around a link that follows names: what others learn from it, odd names, and what happens to it when things around it go. */
let h: House;
let firms: Id<'table'>;
let firm: Id<'field'>;
let link: Id<'field'>;
let elm: Id<'record'>;
let task: Id<'record'>;
let copy: Copy;
let own: Id<'table'>;
let ownName: Id<'field'>;
let follows: Id<'field'>;
const text = (name: string, type = 'text') => ({ name, type, options: {} });
const names = () => `${h.syncsOf(h.clients)}/${copy.id}/names`;
const here = () => h.column(h.clients, own, ownName);
const linked = async () => (await h.column(h.clients, copy.tableId, follows)).map((cell) => (cell as { name: string }[] | null)?.map(({ name }) => name) ?? null);
const personIn = async (who: string, base: string, role: string): Promise<Id<'user'>> => { const id = await h.work.person(who, null); await h.grant(id, base, role); await h.work.signIn(who); return id; };

beforeEach(async () => {
  h = await house();
  const { work, clients } = h;
  const made = await h.table(work.base, 'Firms', [text('Firm', 'longText')]);
  [firms, firm] = [made.id, made.fields[0]!];
  link = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: false, single: false } });
  elm = await work.add(firms, { [firm]: 'Elm' });
  task = await work.add(work.tasks, { [work.name]: 'Poster', [link]: [elm] });
  copy = await h.sync([work.name, link]);
  const table = await h.table(clients, 'My clients', [text('Name')]);
  [own, ownName] = [table.id, table.fields[0]!];
  follows = (await work.must('ada', 'POST', names(), { namesFieldId: copy.of(link), table: { id: own }, makes: true, name: 'Client' })).fieldId;
  await h.settled();
});

describe('what others learn', () => {
  it('whoever manages only the source is not told what the other base does with the names', async () => {
    await personIn('sam', h.work.base, 'owner');
    const view = await h.view(copy.id, h.work.base, 'sam');
    expect(view.names).toEqual([]);
    expect(view.missing).not.toContain('copyRecords');
    const { entries } = await h.work.must('sam', 'GET', `${h.syncsOf(h.work.base)}/${copy.id}/log`);
    expect(JSON.stringify(entries)).not.toMatch(/My clients|Client/);
    await refused(h.work.send('sam', 'POST', `${h.syncsOf(h.work.base)}/${copy.id}/names`, { namesFieldId: copy.of(link), table: { id: own }, makes: true, name: 'X' }), 'notFound');
  });
  it('whoever manages only the copy cannot find out in which base the source is', async () => {
    const eva = await personIn('eva', h.clients, 'owner');
    // Eva can open one table of "Work", but not the one that is synced, and nobody tells her that the two are neighbours.
    await h.work.must('ada', 'PUT', `/bases/${h.work.base}/access`, { principal: { type: 'user', id: eva }, scope: { level: 'table', id: h.work.log }, role: 'viewer' });
    await h.work.signIn('eva');
    const other = (await h.work.must('ada', 'POST', `/workspaces/${h.work.workspaceId}/bases`, { name: 'Third', timeZone: 'UTC' })).id;
    const elsewhere = await h.table(other, 'Elsewhere', [text('A')]);
    await h.work.must('ada', 'PUT', `/bases/${other}/access`, { principal: { type: 'user', id: eva }, scope: { level: 'table', id: elsewhere.id }, role: 'viewer' });
    await h.work.signIn('eva');
    expect((await h.view(copy.id, h.clients, 'eva')).source).toBeNull();
    const probe = (sourceTableId: string, fieldId: string) => h.work.send('eva', 'PATCH', `${h.syncsOf(h.clients)}/${copy.id}`, { along: [{ sourceTableId, fields: [{ fieldId }] }] });
    const [neighbour, stranger] = [await probe(h.work.log, h.work.entry), await probe(elsewhere.id, elsewhere.fields[0]!)];
    expect([neighbour.status, neighbour.body]).toEqual([stranger.status, stranger.body]);
  });
});

describe('odd names', () => {
  it('of thousands of signs, with line breaks and controls, stay one record each and settle', async () => {
    const { work } = h;
    const long = 'ä'.repeat(30_000);
    const odd = [long, `${long}2`, 'a\nb', 'a\u0007b', '\u202Eabc', '   ', '=1+1', '__proto__', 'constructor'];
    const ids: Id<'record'>[] = [];
    for (const name of odd) { const reply = await work.send('ada', 'POST', `${h.tableOf(work.base, firms)}/records`, { records: [{ fields: { [firm]: name } }] }); if (reply.status === 200) ids.push(reply.body.records[0].id); }
    await work.change(task, { [link]: ids });
    await h.settled();
    const before = [await here(), await linked()];
    const events = h.events(own) + h.events(copy.tableId);
    await work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/compare`);
    await h.settled();
    expect([await here(), await linked()]).toEqual(before);
    expect(h.events(own) + h.events(copy.tableId)).toBe(events);
    // What the sync writes there is something a person could save there, too.
    for (const row of await h.rows(h.clients, own)) expect.soft((await work.send('ada', 'PATCH', `${h.tableOf(h.clients, own)}/records`, { records: [{ id: row.id, fields: { [ownName]: row.fields[ownName] } }] })).status, JSON.stringify(row.fields).slice(0, 60)).toBe(200);
  });
});

describe('a table that takes each record only once', () => {
  it('keeps the link that a person made when another record gets the same name', async () => {
    const { work, clients } = h;
    const reverse = work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(own)?.['id'];
    await work.must('ada', 'PATCH', `${h.tableOf(clients, own)}/fields/${reverse}`, { field: { type: 'link', options: { tableId: copy.tableId, single: true } }, acceptLoss: true });
    const mine = await h.add(clients, own, { [ownName]: 'Oak' });
    const [poster] = await h.rows(clients, copy.tableId);
    await h.change(clients, copy.tableId, poster!.id, { [follows]: [mine] });
    await h.settled();
    expect(await linked()).toEqual([['Oak']]);
    await work.add(work.tasks, { [work.name]: 'Flyer', [link]: [await work.add(firms, { [firm]: 'Oak' })] });
    await h.settled();
    expect(await linked()).toEqual([['Oak'], null]);
  });
});

describe('when something goes', () => {
  it('whoever deletes the table or the link is told that a sync follows names there', async () => {
    const said = async (id: string): Promise<string> => (await h.work.must('ada', 'GET', `/bases/${h.clients}/uses?id=${id}`)).warnings.join(' ');
    expect.soft(await said(own)).toMatch(/sync/i);
    expect.soft(await said(follows)).toMatch(/sync/i);
  });
  it('a duplicate or snapshot has an ordinary link that follows nothing', async () => {
    const rules = () => Number(h.work.db.prepare('SELECT count(*) AS n FROM sync_names').get()?.['n']);
    const { id } = await h.work.must('ada', 'POST', `/bases/${h.clients}/duplicate`, {});
    await h.work.running.parts.moving.settled();
    expect(await h.work.must('ada', 'GET', `/moves/${id}`)).toMatchObject({ status: 'ready' });
    await h.settled();
    await h.work.change(elm, { [firm]: 'Fir' }, 'ada', firms);
    await h.settled();
    expect(rules()).toBe(1);
    expect(await here()).toEqual(['Fir']);
    const having = (name: string) => h.work.db.prepare('SELECT 1 FROM records WHERE instr(cells, ?) > 0').all(`"${name}"`).length;
    // The source, its names in the copy, and the record there. The duplicate still has the two of before.
    expect([having('Fir'), having('Elm')]).toEqual([3, 2]);
  });
  it('a link comes back whatever order the two records come back in', async () => {
    const restore = (base: string, ids: string[]) => h.work.must('ada', 'POST', `/bases/${base}/trash/restore`, { ids });
    const [mine] = await h.rows(h.clients, own);
    await h.trash(h.clients, own, [mine!.id]);
    await h.settled();
    await h.work.must('ada', 'POST', `${h.tableOf(h.work.base, h.work.tasks)}/records/delete`, { ids: [task] });
    await h.settled();
    await restore(h.work.base, [task]);
    await h.settled();
    await restore(h.clients, [mine!.id]);
    await h.settled();
    expect(await linked()).toEqual([['Elm']]);
    await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/compare`);
    await h.settled();
    expect(await linked()).toEqual([['Elm']]);
  });
});
