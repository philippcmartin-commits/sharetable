import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { newId, PARCEL_LIMITS } from '@sharetable/shared';
import type { ArrivalReport, Id, LeftOut } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { inLanguage } from '../../src/language/inLanguage.ts';
import { office } from '../automationApi/office.ts';
import type { Office } from '../automationApi/office.ts';
import { when } from '../pages/studio.ts';
import { filesIn, idsIn, written } from './parcels.ts';

type Loose = Record<string, unknown>;
let s: Office;
let ada: Id<'user'>;
beforeAll(async () => { s = await office(); ada = s.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'] as Id<'user'>; }, 30_000);

const NOW = '2026-12-01T10:00:00.000Z';
const field = (name: string, type = 'text', options: unknown = {}, more: Loose = {}) => ({ id: newId('field'), name, type, options, ...more });
const table = (name: string, fields: { id: string }[], more: Loose = {}) => ({ id: newId('table'), name, primaryFieldId: fields[0]!.id, fields, views: [], records: 0, ...more });
const record = (cells: Loose = {}, more: Loose = {}) => ({ id: newId('record'), createdAt: NOW, cells, ...more });
const parcel = (tables: object[], more: Loose = {}) => ({
  format: 'sharetable-parcel', version: 1, from: { program: 'By hand', id: null, readAt: NOW }, base: { name: 'Moved in', timeZone: 'UTC' }, people: [], tables, automations: [], interfaces: [], left: [], ...more,
});
interface Came { base: Id<'base'>; report: ArrivalReport; left: LeftOut[]; rows(sql: string): Loose[] }
async function unpack(folder: string): Promise<{ why: string | null; came: Came }> {
  const { moving } = s.running.parts;
  const { id, done } = moving.unpack({ from: folder, workspaceId: s.workspaceId as Id<'workspace'>, userId: ada, name: null, people: { match: 'names' }, need: () => undefined });
  const why = await done;
  const base = moving.read(ada, id).baseId!;
  const report = why === null ? moving.report(base) : null!;
  return { why, came: { base, report, left: report?.left ?? [], rows: (sql) => s.db.prepare(sql).all(base) } };
}
async function comes(...folder: Parameters<typeof written>): Promise<Came> {
  const { why, came } = await unpack(written(...folder));
  expect(why).toBeNull();
  return came;
}
const FIELDS = 'SELECT f.* FROM fields f JOIN tables t ON t.id = f.table_id WHERE t.base_id = ? ORDER BY t.position, f.position';
const RECORDS = 'SELECT r.* FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ? ORDER BY r.number';
const cellsOf = (row: Loose | undefined): unknown[] => Object.values(JSON.parse(String(row?.['cells'])) as Loose);

describe('a parcel as a whole that is not one', () => {
  it.each([
    ['another version', () => written({ ...parcel([]), version: 2 })], ['something more', () => written({ ...parcel([]), secrets: [] })], ['not JSON', () => written('{')],
    ['1001 fields in a table', () => written(parcel([table('Wide', Array.from({ length: 1001 }, (_, index) => field(`F${index}`)))]))],
    ['a table without a field', () => written(parcel([{ ...table('Empty', [field('Name')]), fields: [] }]))], ['no parcel.json', () => join(written(parcel([])), 'files')],
    ['a very deep one', () => written(JSON.stringify(parcel([table('Deep', [field('Name', 'text', 'here')])])).replace('"here"', '['.repeat(50_000) + ']'.repeat(50_000)))],
  ])('%s', async (_, folder) => {
    const before = s.db.prepare('SELECT count(*) AS n FROM bases').get();
    expect((await unpack(folder())).why).toBe('broken');
    expect(s.db.prepare('SELECT count(*) AS n FROM bases').get()).toEqual(before);
  });
});

describe('fields', () => {
  it('of circles and with options of the wrong kind don’t get in, and stop nothing', async () => {
    const [name, there] = [field('Name'), newId('table')];
    const [a, b, c] = [newId('field'), newId('field'), newId('field')];
    const link = field('Link', 'link', { tableId: there });
    const [up, down] = [newId('field'), newId('field')];
    const came = await comes(parcel([
      { ...table('Circles', [
        name, link, { ...field('A', 'formula', { formula: `{${b}} + 1` }, { compare: true }), id: a }, { ...field('B', 'formula', { formula: `{${c}} + 1` }), id: b }, { ...field('C', 'formula', { formula: `{${a}} + 1` }), id: c },
        field('Self', 'formula', { formula: '{Self} + 1' }), { ...field('Up', 'lookup', { linkFieldId: link.id, targetFieldId: down }), id: up }, { ...field('Down', 'lookup', { linkFieldId: link.id, targetFieldId: up }), id: down },
        field('Choice', 'singleSelect', { options: 'none' }), field('Number', 'number', { precision: 99 }), field('Nowhere', 'link', { tableId: newId('table') }), field('Broken', 'formula', { formula: 'SUM(((' }),
        field('Far', 'rollup', { linkFieldId: newId('field'), targetFieldId: name.id, formula: 'SUM(values)' }), field('Works', 'formula', { formula: '1 + 1' }), field('Proto', 'text', { __proto__: null, constructor: 1 }),
      ]), id: there },
    ]), { [there]: [record({ [name.id]: 'One' }, { shown: { [a]: 7 } })] });
    const rows = came.rows(FIELDS);
    expect(rows.map((row) => [row['name'], row['type']])).toEqual([['Name', 'text'], ['Link', 'link'], ['A', 'longText'], ['Works', 'formula']]);
    expect(came.left.filter((one) => one.how === 'missing').map((one) => one.where.split(' / ')[1]).sort()).toEqual(['B', 'Broken', 'C', 'Choice', 'Down', 'Far', 'Nowhere', 'Number', 'Proto', 'Self', 'Up']);
    const [row] = came.rows(RECORDS);
    expect(cellsOf(row)).toEqual(['One', '7']);
    expect(Object.values(JSON.parse(String(row?.['computed'])) as Loose)).toEqual([2]);
  });
  it('named after things in another base stay strangers to it', async () => {
    const name = field('Name');
    const mine = table('Mine', [name, field('Theirs', 'link', { tableId: s.tasks }), field('Hours', 'formula', { formula: `{${s.hours}}` })]);
    const views = [{ id: newId('view'), name: 'Filtered', config: { type: 'grid', filter: when(s.name, 'is', 'x'), sort: [], fields: [{ fieldId: s.name, hidden: false }], color: null, group: [], rowHeight: 'short' } }];
    const steps = [{ id: newId('step'), type: 'deleteRecord', tableId: s.tasks, recordId: { k: 'ref', from: 'trigger', path: ['id'] } }];
    const source = { tableId: s.tasks, filter: null, sort: [], fields: [{ fieldId: s.name, editable: false }], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null };
    const draft = { trigger: { type: 'recordCreated', tableId: s.tasks }, steps };
    const page = { type: 'record', source, buttons: [] };
    const came = await comes(parcel([{ ...mine, views }], {
      automations: [{ id: newId('automation'), name: 'Theirs', draft, published: draft }],
      interfaces: [{ id: newId('interface'), name: 'Theirs', pages: [{ id: newId('page'), name: 'Theirs', draft: page, published: page }] }],
    }));
    expect(came.rows(FIELDS).map((row) => row['name'])).toEqual(['Name']);
    expect(came.left).toEqual(expect.arrayContaining([expect.objectContaining({ what: 'view', how: 'changed' }), expect.objectContaining({ what: 'automation' }), expect.objectContaining({ what: 'page', how: 'missing' })]));
    // Not published, so it never runs, and nothing of the other base stands in what others can see.
    expect(came.rows('SELECT live_version FROM automations WHERE base_id = ?')).toEqual([{ live_version: null }]);
    const all = JSON.stringify([came.rows('SELECT v.config FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ?'), came.rows('SELECT p.draft FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?')]);
    expect(all).not.toContain(s.tasks);
    expect(all).not.toContain(s.name);
  });
  it('with the same names and IDs, and names that are too long', async () => {
    const same = field('Same');
    const came = await comes(parcel([
      table('Things', [field('Name'), same, field('same'), { ...field('Other'), id: same.id }, field('x'.repeat(1000)), field('')]), table('things', [field('Name')]), table('\u0000', [field('Name')]),
    ]));
    expect(came.rows('SELECT name FROM tables WHERE base_id = ? ORDER BY position').map((row) => row['name'])).toEqual(['Things', 'things 2', 'Table']);
    expect(came.rows(FIELDS).slice(0, 5).map((row) => String(row['name']).slice(0, 8))).toEqual(['Name', 'Same', 'same 2', 'xxxxxxxx', 'Field']);
    expect(came.left.filter((one) => one.how === 'missing')).toHaveLength(1);
  });
});

describe('records', () => {
  it('that are no records, that lie or that name what isn’t there', async () => {
    const [name, number, choice, email] = [field('Name'), field('Number', 'number', { precision: 0 }), field('Choice', 'singleSelect', { options: [{ id: 'selAAAAAAAAAAAAAA', name: 'A', color: 'blue' }] }), field('Mail', 'email')];
    const self = newId('table');
    const link = field('Link', 'link', { tableId: self });
    const good = record({ [name.id]: 'Good', [number.id]: 1, [choice.id]: 'selAAAAAAAAAAAAAA' }, { number: 5 });
    const came = await comes(parcel([{ ...table('Odd', [name, number, choice, email, link]), id: self, records: 1_000_000 }]), { [self]: [
      good, '{', 'null', '[]', '{"__proto__":{"isAdmin":true}}', { ...good }, { ...record(), id: 'rec' }, { ...record(), createdAt: 'yesterday' },
      `{"id":"${newId('record')}","createdAt":"${NOW}","cells":{"__proto__":{"x":1},"${name.id}":"Proto"}}`,
      record({ [name.id]: { a: 1 }, [number.id]: 'many', [choice.id]: 'selBBBBBBBBBBBBBB', [email.id]: ['x'], [link.id]: [good.id, newId('record'), 7, good.id], [newId('field')]: 'x', other: 1 }, { number: 5 }),
      record({ [name.id]: 'High' }, { number: 9e15 }), 'x'.repeat(PARCEL_LIMITS.lineBytes + 1), record({ [name.id]: 'Last' }),
    ] });
    const rows = came.rows(RECORDS);
    expect(rows.map((row) => row['number'])).toEqual([5, 6, 7, 8, 9]);
    expect(cellsOf(rows[0])).toEqual(['Good', 1, expect.stringMatching(/^sel(?!A{14})/)]);
    expect(cellsOf(rows[2])).toEqual([]);
    expect(({} as Loose)['isAdmin']).toBeUndefined();
    expect(came.rows('SELECT l.* FROM links l JOIN fields f ON f.id = l.link_field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?')).toHaveLength(1);
    expect(came.report.counts).toContainEqual({ what: 'records', there: 1_000_000, here: 5 });
    expect(came.report.counts).toContainEqual({ what: 'links', there: 3, here: 1 });
    expect(came.left.filter((one) => one.what === 'record').reduce((sum, one) => sum + (one.count ?? 1), 0)).toBe(8);
  });
  it('linked to one of a table that the link does not lead to', async () => {
    const [name, other] = [field('Name'), field('Name')];
    const [here, there] = [newId('table'), newId('table')];
    const link = field('Link', 'link', { tableId: there });
    const [mine, theirs] = [record({}), record({})];
    const came = await comes(parcel([{ ...table('Here', [name, link]), id: here, records: 1 }, { ...table('There', [other]), id: there, records: 1 }]), {
      [here]: [record({ [link.id]: [mine.id, theirs.id] }), mine], [there]: [theirs],
    });
    expect(came.report.counts).toContainEqual({ what: 'links', there: 2, here: 1 });
    expect(came.left).toMatchObject([{ what: 'link', how: 'missing', where: 'Here / Link' }]);
  });
  it('by the hundred thousand, with little memory', async () => {
    const name = field('Name');
    const one = table('Many', [name]);
    const folder = written(parcel([one]));
    const out = createWriteStream(join(folder, 'records', `${one.id}.jsonl`));
    const lines = `${'{"id":"nothing"}\n'.repeat(999)}${'x\n'}`;
    for (let index = 0; index < 300; index += 1) if (!out.write(lines)) await new Promise((resolve) => { out.once('drain', resolve); });
    await new Promise<void>((resolve) => { out.end(resolve); });
    globalThis.gc?.();
    const before = process.memoryUsage().rss;
    let most = before;
    const timer = setInterval(() => { most = Math.max(most, process.memoryUsage().rss); }, 20);
    const { why, came } = await unpack(folder);
    clearInterval(timer);
    expect(why).toBeNull();
    expect(came.left).toHaveLength(2);
    expect(came.left.reduce((sum, { count = 1 }) => sum + count, 0)).toBe(300_000);
    expect((most - before) / 1e6).toBeLessThan(400);
  }, 60_000);
});

describe('files', () => {
  it('only as they were promised, and only from the folder', async () => {
    const [name, files] = [field('Name'), field('Files', 'attachment')];
    const one = table('Files', [name, files]);
    const content = 'the plan';
    const right = { path: 'a'.repeat(16), filename: '..\\..\\plan<b>.txt', size: content.length, sha256: createHash('sha256').update(content).digest('hex') };
    const before = filesIn(join(s.folder, 'attachments')).length;
    const cell = (...some: object[]) => record({ [files.id]: some });
    const came = await comes(parcel([one]), { [one.id]: [
      cell(right), cell({ ...right, path: '../../sharetable.db' }), cell({ ...right, sha256: '0'.repeat(64) }), cell({ ...right, size: 3 }), cell({ ...right, size: 1e12 - 1e12 + 9 }), cell({ ...right, path: 'b'.repeat(16) }), cell({ path: 1 }),
      record({ [files.id]: ['attAAAAAAAAAAAAAA'] }),
    ] }, { [right.path]: content });
    const rows = came.rows('SELECT a.filename FROM attachments a JOIN fields f ON f.id = a.field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?');
    expect(rows).toHaveLength(1);
    expect(String(rows[0]?.['filename'])).not.toMatch(/[\\/]/);
    expect(filesIn(join(s.folder, 'attachments'))).toHaveLength(before + 1);
    expect(came.rows(RECORDS)).toHaveLength(8);
    expect(came.left.reduce((sum, { count = 1 }) => sum + count, 0)).toBe(7);
  });
  it('of a record that does not get in are not kept', async () => {
    const [name, files] = [field('Name'), field('Files', 'attachment')];
    const content = 'the plan';
    const file = { path: 'a'.repeat(16), filename: 'plan.txt', size: content.length, sha256: createHash('sha256').update(content).digest('hex') };
    const one = record({ [files.id]: [file] });
    const things = table('Things', [name, files], { records: 2 });
    const before = filesIn(join(s.folder, 'attachments')).length;
    const { report } = await comes(parcel([things]), { [things.id]: [one, one] }, { [file.path]: content });
    expect(filesIn(join(s.folder, 'attachments')).length).toBe(before + 1);
    expect(report.counts).toEqual(expect.arrayContaining([{ what: 'files', there: 2, here: 1 }, { what: 'records', there: 2, here: 1 }]));
  });
  it('not beyond what the storage may hold', async () => {
    const files = field('Files', 'attachment');
    const one = table('Files', [field('Name'), files]);
    const { why } = await unpack(written(parcel([one]), { [one.id]: [record({ [files.id]: [{ path: 'a'.repeat(16), filename: 'x', size: 1e15, sha256: '0'.repeat(64) }] })] }));
    expect(why).toBe('noSpace');
  });
});

describe('views, automations and pages', () => {
  const grid = { type: 'grid', filter: null as unknown, sort: [], fields: [], color: null, mayReveal: false, group: [], rowHeight: 'short' };
  it('with an ID that is there twice, a record that is not there, or a name that does not fit', async () => {
    const [id, gone] = [newId('view'), newId('record')];
    const [there, name] = [newId('table'), field('Name')];
    const link = field('Link', 'link', { tableId: there, reverseFieldId: null, side: 'from', single: false });
    const one = { ...table('One', [name, link], { views: [{ id, name: ' ', config: { ...grid, filter: when(link.id, 'hasAnyOf', [gone]) } }] }), id: there };
    const { left, rows } = await comes(parcel([one, table('Two', [field('Name')], { views: [{ id, name: 'Again', config: grid }] })], {
      interfaces: [{ id: newId('interface'), name: 'Home', description: 'x'.repeat(6000), pages: [] }],
    }));
    expect(left.map(({ what, how, where, original }) => [what, how, where, original?.slice(0, 17)])).toEqual(expect.arrayContaining([
      ['view', 'missing', 'Two / Again', expect.anything()], ['view', 'changed', 'One / View', ' '], ['value', 'missing', 'Filters, conditions and scripts', gone], ['interface', 'changed', 'Home', 'x'.repeat(17)],
    ]));
    expect(rows('SELECT v.name FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ? ORDER BY t.position, v.position').map((row) => row['name'])).toEqual(['View', 'All records']);
  });
  it('that are made because there are none are called in the language of whoever moves the base', async () => {
    const { rows } = await inLanguage('de', () => comes(parcel([table('One', [field('Number', 'number', { precision: 0 })])])));
    expect(rows('SELECT v.name FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ?')).toEqual([{ name: 'Alle Datensätze' }]);
  });
  it('that are none are named in the report', async () => {
    const one = table('Things', [field('Name')], { views: [{ id: newId('view'), name: 'Odd', config: { type: 'map' } }, { id: newId('view'), name: 'Nothing', config: null }] });
    const [twice, step] = [newId('automation'), newId('step')];
    const nothing = { trigger: { type: null }, steps: [] };
    const page = newId('page');
    const came = await comes(parcel([one], {
      automations: [{ id: twice, name: 'One', draft: nothing }, { id: twice, name: 'Two', draft: nothing }, { id: newId('automation'), name: 'Odd', draft: { ...nothing, steps: [{ id: step, type: 'format disk' }] } }, { id: newId('automation'), name: 'Text', draft: 'x', published: 7 }],
      interfaces: [{ id: newId('interface'), name: 'Portal', pages: [
        { id: page, name: 'Start', draft: { type: 'overview', text: '', pageIds: [page, newId('page')] }, published: { type: 'overview', text: '', pageIds: [newId('page')] } }, { id: newId('page'), name: 'Odd', draft: { type: 'code' } },
      ] }],
    }));
    expect(came.rows("SELECT v.name FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ?")).toEqual([{ name: 'All records' }]);
    expect(came.rows('SELECT name FROM automations WHERE base_id = ?')).toEqual([{ name: 'One' }]);
    expect(came.rows('SELECT p.name FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?')).toEqual([{ name: 'Start' }]);
    expect(came.left.filter((left) => left.how === 'missing').map((left) => left.what).sort()).toEqual(['automation', 'automation', 'automation', 'page', 'view', 'view']);
    expect(idsIn(JSON.stringify(came.rows('SELECT p.draft, p.published FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ?')))).not.toContain(page);
  });
});

describe('comments', () => {
  it('arrive in order under their author, and what makes no sense is said', async () => {
    const [writer, reader, nobody] = [newId('user'), newId('user'), newId('user')];
    const [first, answer, lost, long] = [newId('comment'), newId('comment'), newId('comment'), newId('comment')];
    const [name, tableId] = [field('Name'), newId('table')];
    const comment = (id: string, more: Loose = {}) => ({ id, author: writer, at: NOW, text: 'Text', ...more });
    const comments = [
      comment(first, { text: `Ask @[${reader}] or @[${nobody}]` }), comment(answer, { replyTo: first, author: reader, editedAt: '2026-12-01T10:00:00Z' }), comment(answer), comment(lost, { replyTo: newId('comment') }),
      comment(newId('comment'), { author: nobody }), comment(long, { text: 'x'.repeat(10_500) }),
    ];
    const people = [{ id: writer, name: 'Writer', email: null }, { id: reader, name: 'Reader', email: null }];
    const { report, left, rows } = await comes(parcel([table('T', [name], { id: tableId, records: 2 })], { people }), { [tableId]: [record({}, { comments }), record({}, { comments: [comment(first)] })] });
    const came = rows('SELECT c.*, u.name FROM comments c JOIN records r ON r.id = c.record_id JOIN tables t ON t.id = r.table_id JOIN users u ON u.id = c.author_id WHERE t.base_id = ? ORDER BY r.number, c.rowid');
    expect(came.map((one) => [one['name'], one['reply_to'] !== null, String(one['text']).length])).toEqual([['Writer', false, expect.any(Number)], ['Reader', true, 4], ['Writer', false, 4], ['Writer', false, 10_000], ['Writer', false, 4]]);
    expect(came[1]).toMatchObject({ reply_to: came[0]!['id'], created_at: NOW, edited_at: '2026-12-01T10:00:00.000Z' });
    // The same comment on two records is two comments, and both names in a text are people here or stay as they were.
    expect(new Set(came.map((one) => one['id'])).size).toBe(5);
    expect(came[0]!['text']).toMatch(new RegExp(`^Ask @\\[usr\\w{14}\\] or @\\[${nobody}\\]$`));
    expect(came[0]!['text']).not.toContain(reader);
    expect(report.counts.find(({ what }) => what === 'comments')).toEqual({ what: 'comments', there: 7, here: 5 });
    expect(left.filter(({ where }) => where === 'T / Comments').map(({ how, why }) => [how, why.slice(0, 20)])).toEqual([['missing', 'Another comment has '], ['changed', 'The comment that thi'], ['missing', 'Nobody knows who wro'], ['changed', 'This comment was too']]);
  });
  it('an answer to an answer goes to the first comment of its thread, and nothing is said', async () => {
    const [writer, first, second, third, fourth] = [newId('user'), newId('comment'), newId('comment'), newId('comment'), newId('comment')];
    const [name, tableId] = [field('Name'), newId('table')];
    const comment = (id: string, replyTo: string | null) => ({ id, author: writer, at: NOW, text: 'Text', replyTo });
    const { left, rows } = await comes(parcel([table('T', [name], { id: tableId, records: 1 })], { people: [{ id: writer, name: 'Writer', email: null }] }),
      { [tableId]: [record({}, { comments: [comment(first, null), comment(second, first), comment(third, second), comment(fourth, third)] })] });
    const came = rows('SELECT c.id, c.reply_to FROM comments c JOIN records r ON r.id = c.record_id JOIN tables t ON t.id = r.table_id WHERE t.base_id = ? ORDER BY c.rowid');
    expect(came.map((one) => one['reply_to'])).toEqual([null, ...[1, 2, 3].map(() => came[0]!['id'])]);
    expect(left.filter(({ where }) => where === 'T / Comments')).toEqual([]);
  });
});

it('what a reader has counted in the other program stands in the report, and otherwise the parcel is counted', async () => {
  const [name, tableId] = [field('Name'), newId('table')];
  const { report } = await comes({ ...parcel([table('T', [name], { id: tableId, records: 1 })]), counted: { fields: 7, comments: 2, files: 0 } }, { [tableId]: [record({})] });
  const counts = Object.fromEntries(report.counts.map(({ what, there, here }) => [what, [there, here]]));
  expect(counts).toMatchObject({ tables: [1, 1], fields: [7, 1], records: [1, 1], comments: [2, 0], files: [0, 0] });
});
