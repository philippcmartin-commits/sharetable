import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CsvFile, MoveState } from '@sharetable/shared';
import { dataFolder, firstAdmin, startIn } from '../../app/client.ts';
import type { Browser } from '../../app/client.ts';
import type { Running } from '../../../src/app/start.ts';
import { form, wizard } from '../files/importing.ts';
import type { Sent } from '../files/importing.ts';

let [running, ada, workspaceId, folder]: [Running, Browser, string, string] = [undefined as never, undefined as never, '', dataFolder()];
let steps: ReturnType<typeof wizard>;
beforeAll(async () => {
  running = await startIn(folder);
  ({ ada, workspaceId } = await firstAdmin(running));
  steps = wizard(ada, workspaceId);
}, 30_000);
/** Files in, a base out, with everything as it was guessed. */
async function made(files: Record<string, Sent>, body: object = {}) {
  const { path, files: looks } = await steps.begin(files);
  const state = await steps.start(path, body);
  expect(state, JSON.stringify(state)).toMatchObject({ status: 'ready', problem: null });
  return { looks: looks as CsvFile[], state, content: await steps.content(state.baseId!), report: await steps.report(state.baseId!) };
}
/** Every bit of an import that nobody finished has to be gone. */
const nothingLeft = async (): Promise<void> => {
  await running.parts.moving.settled();
  const { db } = running.parts.store;
  expect(readdirSync(join(folder, 'moving'))).toEqual([]);
  expect(db.prepare('SELECT count(*) AS n FROM bases WHERE arriving = 1').get()).toEqual({ n: 0 });
  expect(db.prepare('SELECT count(*) AS n FROM records r LEFT JOIN tables t ON t.id = r.table_id WHERE t.id IS NULL').get()).toEqual({ n: 0 });
};

describe('several CSV files', () => {
  it('become one base, with types, choices and days as the file writes them', async () => {
    const { content, looks, state, report } = await made({
      'Projects.csv': 'Name;Budget;Start;State;Done;Mail\nHouse;1.234,50;31.12.2026;Open;yes;a@example.com\nRoof;7,25;01.02.2027;Done;no;\nDoor;;;Open;;b@example.com\nGate;1;;Open;;\nWall;2;;Open;;\nWell;3;;Done;;\n',
      'Times.csv': 'When,Note\n2026-12-26 09:30,"Two\nlines, ""quoted"""\n2026-12-27T10:00:00Z,x\n',
    }, { timeZone: 'Europe/Berlin' });
    expect(state.name).toBe('Projects');
    expect(looks.map(({ separator, encoding, rows }) => [separator, encoding, rows])).toEqual([[';', 'utf8', 6], [',', 'utf8', 2]]);
    expect(content['Projects']!.types).toEqual({ Name: 'text', Budget: 'number', Start: 'date', State: 'singleSelect', Done: 'checkbox', Mail: 'email' });
    expect(content['Projects']!.records.slice(0, 2)).toEqual([
      { Name: 'House', Budget: 1234.5, Start: '2026-12-31', State: 'Open', Done: true, Mail: 'a@example.com' }, { Name: 'Roof', Budget: 7.25, Start: '2027-02-01', State: 'Done' },
    ]);
    // A time without a zone is one of the base.
    expect(content['Times']!.records).toEqual([{ When: '2026-12-26T08:30:00.000Z', Note: 'Two\nlines, "quoted"' }, { When: '2026-12-27T10:00:00.000Z', Note: 'x' }]);
    expect(report.left).toEqual([expect.objectContaining({ where: 'Projects / Done', how: 'changed', count: 4 })]);
    expect(report.from.program).toBe('CSV files');
    await nothingLeft();
  });
  it('are read in every encoding', async () => {
    const text = 'Name,Città\nMüller,Zoë\nŻółw,“€”\n';
    const utf16 = Buffer.from(`\ufeff${text}`, 'utf16le');
    const latin = Buffer.concat([Buffer.from('Name,Citt\xe0\nM\xfcller,Zo\xeb\nPreis,\x93\x80\x94\n', 'latin1')]);
    const { content, looks } = await made({
      'plain.csv': text, 'bom.csv': `\ufeff${text}`, 'little.csv': utf16, 'big.csv': Buffer.from(utf16).swap16(), 'unmarked.csv': Buffer.from('Name,City\nMüller,Köln\n', 'utf16le'), 'latin.csv': latin,
    });
    expect(looks.map(({ encoding }) => encoding)).toEqual(['utf8', 'utf8', 'utf16le', 'utf16be', 'utf16le', 'windows1252']);
    for (const name of ['plain', 'bom', 'little', 'big']) expect(content[name]!.records, name).toEqual([{ Name: 'Müller', Città: 'Zoë' }, { Name: 'Żółw', Città: '“€”' }]);
    expect(content['unmarked']!.records).toEqual([{ Name: 'Müller', City: 'Köln' }]);
    expect(content['latin']!.records).toEqual([{ Name: 'Müller', Città: 'Zoë' }, { Name: 'Preis', Città: '“€”' }]);
  });
  it('can be empty, have one column, names twice, short and long rows', async () => {
    const { content, looks, report } = await made({ 'none.csv': '', 'head.csv': 'A,B\n', 'one.csv': 'Word\none\n\ntwo\n', 'twice.csv': 'Name,name,,X\n1,2,3,4,5\n6\n,,,\n', 'one.CSV': 'Word\nthree\n' });
    expect(looks[0]).toMatchObject({ rows: 0, columns: [] });
    expect(content['head']).toEqual({ types: { A: 'text', B: 'text' }, records: [] });
    expect(content['one']!.records).toEqual([{ Word: 'one' }, { Word: 'two' }]);
    expect(content['one 2']!.records).toEqual([{ Word: 'three' }]);
    expect(content['twice']!.records).toEqual([{ Name: 1, 'name (2)': 2, 'Column 3': 3, X: 4, 'Column 5': 5 }, { Name: 6 }]);
    expect(report.left).toContainEqual(expect.objectContaining({ where: 'none.csv', why: 'The file is empty' }));
  });
  it('nothing at all is refused, and the import can go on', async () => {
    const { path } = await steps.begin({ 'none.csv': '' });
    expect(await ada.send('POST', `${path}/start`, {})).toMatchObject({ status: 400, body: { error: { message: 'There is nothing in these files' } } });
    await steps.must('POST', `${path}/files`, form('A\n1\n', 'a.csv'));
    expect((await steps.start(path)).status).toBe('ready');
    expect((await ada.send('GET', path)).status).toBe(404);
  });
});

describe('links between files', () => {
  const files = { 'Customers.csv': 'Name,City\n"Smith, Ltd",Bonn\nJones,Ulm\nWeber,Ulm\nWeber,Bonn\nA,x\nB,x\nC,x\nD,x\nE,x\nF,x\nG,x\n', 'Orders.csv': 'No,Customer,Count\n1,"Smith, Ltd",3\n2,"Jones, A",4\n3,B,5\n' };
  it('are offered and only made if somebody says so', async () => {
    const { path } = await steps.begin(files);
    const { links, files: [customers, orders] } = await steps.view(path);
    expect(links).toEqual([{ file: 2, column: 1, toFile: 1, values: 3, found: 3 }]);
    const plan = (view: CsvFile, change: (column: CsvFile['columns'][number]) => object = () => ({})) => ({ file: view.file, name: view.table, columns: view.columns.map((column) => {
      const { source, name, type, precision, decimal, dayFirst } = column;
      return { source, name, type, precision, decimal, dayFirst, ...change(column) };
    }) });
    const { baseId } = await steps.start(path, { name: 'Shop', tables: [plan(customers as CsvFile), plan(orders as CsvFile, ({ name }) => (name === 'Customer' ? { linkTo: 1 } : {}))] });
    const content = await steps.content(baseId!);
    expect(content['Orders']!.records.map((record) => record['Customer'])).toEqual([['Smith, Ltd'], ['Jones', 'A'], ['B']]);
    expect(content['Orders']!.types['Customer']).toBe('link');
  });
  it('to a name that is there twice or not at all are in the report with their row', async () => {
    const { path } = await steps.begin({ ...files, 'More.csv': 'No,Customer\n1,Weber\n2,Nobody\n3,Jones\n' });
    const text = { type: 'text' };
    const { baseId } = await steps.start(path, { tables: [{ file: 1, name: 'Customers', columns: [{ source: 0, name: 'Name', ...text }] }, { file: 3, name: 'More', columns: [{ source: 0, name: 'No', ...text }, { source: 1, name: 'Customer', ...text, linkTo: 1 }] }] });
    const { left } = await steps.report(baseId!);
    expect(left).toEqual(expect.arrayContaining([
      expect.objectContaining({ where: 'More / Customer, row 2', what: 'link', original: 'Weber', why: 'Several records of the other table have this name' }),
      expect.objectContaining({ where: 'More / Customer, row 3', what: 'link', original: 'Nobody', why: 'No record of the other table has this name' }),
      expect.objectContaining({ where: 'Customers.csv / City', why: 'This column was not chosen' }), expect.objectContaining({ where: 'Orders.csv', why: 'This file was not chosen' }),
    ]));
    expect((await steps.content(baseId!))['More']!.records.map((record) => record['Customer'])).toEqual([undefined, undefined, ['Jones']]);
  });
  it('are not offered for numbers that only happen to be there', async () => {
    const { path } = await steps.begin({ 'Rooms.csv': 'No,Size\n1,20\n2,30\n3,40\n', 'Guests.csv': 'Name,Nights,Room\nA,1,2\nB,2,3\nC,3,1\n' });
    expect((await steps.view(path)).links).toEqual([{ file: 2, column: 2, toFile: 1, values: 3, found: 3 }]);
    await steps.must('DELETE', path);
  });
  it('are not offered if a good part of the values is no name', async () => {
    const { path } = await steps.begin({ 'Rooms.csv': 'Name,Size\nRed,20\nBlue,30\nGreen,40\n', 'Guests.csv': 'Name,Wish\nA,Red\nB,Blue\nC,Green\nD,A quiet one\n' });
    expect((await steps.view(path)).links).toEqual([]);
    await steps.must('DELETE', path);
  });
});

describe('what the person says', () => {
  it('counts more than the guess: encoding, separator, header, type and the order of days', async () => {
    const { path, files: [look] } = await steps.begin({ 'x.csv': 'a;b|01/02/2026\nc;d|03/04/2026\n' });
    expect(look).toMatchObject({ separator: ';', hasHeader: true, rows: 1 });
    const changed = await steps.must('PATCH', `${path}/files/1`, { hasHeader: false, separator: '|' }) as CsvFile;
    expect(changed).toMatchObject({ separator: '|', hasHeader: false, rows: 2, columns: [{ name: 'Column 1' }, { name: 'Column 2', type: 'date', isDayUnclear: true }], preview: [['a;b', '01/02/2026'], ['c;d', '03/04/2026']] });
    const columns = [{ source: 1, name: 'Day', type: 'date', dayFirst: false }, { source: 0, name: 'Text', type: 'number' }];
    const { baseId } = await steps.start(path, { name: 'Days', tables: [{ file: 1, name: 'T', columns }] });
    expect((await steps.content(baseId!))['T']!.records).toEqual([{ Day: '2026-01-02' }, { Day: '2026-03-04' }]);
    // What doesn't fit is told with its row and never lost.
    expect((await steps.report(baseId!)).left).toEqual([expect.objectContaining({ where: 'T / Text, row 1', original: 'a;b', why: 'This text is not a number' }), expect.objectContaining({ where: 'T / Text, row 2', original: 'c;d' })]);
  });
  it.each([
    ['a file that isn’t there', [{ file: 9, name: 'T', columns: [{ source: 0, name: 'A', type: 'text' }] }]],
    ['a column that isn’t there', [{ file: 1, name: 'T', columns: [{ source: 7, name: 'A', type: 'text' }] }]],
    ['a checkbox as the name', [{ file: 1, name: 'T', columns: [{ source: 0, name: 'A', type: 'checkbox' }] }]],
    ['a link to itself', [{ file: 1, name: 'T', columns: [{ source: 0, name: 'A', type: 'text' }, { source: 1, name: 'B', type: 'text', linkTo: 1 }] }]],
    ['a link to nowhere', [{ file: 1, name: 'T', columns: [{ source: 0, name: 'A', type: 'text' }, { source: 1, name: 'B', type: 'text', linkTo: 2 }] }]],
    ['a column twice', [{ file: 1, name: 'T', columns: [{ source: 0, name: 'A', type: 'text' }, { source: 0, name: 'B', type: 'text' }] }]],
  ])('is refused if it can’t be done: %s', async (_, tables) => {
    const { path } = await steps.begin({ 'x.csv': 'a,b\n1,2\n' });
    expect((await ada.send('POST', `${path}/start`, { tables })).status).toBe(400);
    expect((await steps.view(path)).files).toHaveLength(1);
    await steps.must('DELETE', path);
  });
  it('a column with too many different choices becomes text', async () => {
    const rows = Array.from({ length: 2001 }, (_, at) => `${at},c${at}`).join('\n');
    const { path } = await steps.begin({ 'x.csv': `No,Choice\n${rows}\n` });
    const { baseId } = await steps.start(path, { tables: [{ file: 1, name: 'T', columns: [{ source: 0, name: 'No', type: 'number' }, { source: 1, name: 'Choice', type: 'singleSelect' }] }] });
    expect((await steps.content(baseId!))['T']!.types['Choice']).toBe('text');
    expect((await steps.report(baseId!)).left).toEqual([expect.objectContaining({ where: 'T / Choice', how: 'changed' })]);
  });
});

describe('limits', () => {
  it('50 files are one base, and one more is refused', async () => {
    const { path } = await steps.begin(Object.fromEntries(Array.from({ length: 50 }, (_, at) => [`t${at}.csv`, `Name,No\nx${at},${at}\n`])));
    expect(await ada.send('POST', `${path}/files`, form('A\n', 'more.csv'))).toMatchObject({ status: 413 });
    const { baseId } = await steps.start(path);
    const content = await steps.content(baseId!);
    expect(Object.keys(content)).toHaveLength(50);
    expect(content['t49']!.records).toEqual([{ Name: 'x49', No: 49 }]);
  });
  it('a quotation mark that never ends, and a file that is none, are told as such', async () => {
    const { path } = await steps.begin();
    const never = await ada.send('POST', `${path}/files`, form(`A,B\n1,"${'x'.repeat(3_000_000)}`, 'x.csv'));
    expect(never).toMatchObject({ status: 400, body: { error: { message: expect.stringContaining('It begins in line 2') } } });
    const wide = await ada.send('POST', `${path}/files`, form(','.repeat(1_000_000), 'x.csv'));
    expect(wide.status).toBe(400);
    expect((await ada.send('POST', `${path}/files`, form(Buffer.from('PK\x03\x04 and so on', 'latin1'), 'x.zip'))).status).toBe(400);
    const old = await ada.send('POST', `${path}/files`, form(Buffer.from('\xd0\xcf\x11\xe0\xa1\xb1 and so on', 'latin1'), 'x.xls'));
    expect(old).toMatchObject({ status: 400, body: { error: { message: expect.stringContaining('This is an Excel file') } } });
    expect((await steps.view(path)).files).toEqual([]);
    await steps.must('DELETE', path);
    await nothingLeft();
  });
  it('one person can’t have endless imports waiting', async () => {
    const paths = [];
    for (let count = 0; count < 5; count += 1) paths.push((await steps.begin()).path);
    expect((await ada.send('POST', steps.imports)).code).toBe('busy');
    for (const path of paths) await steps.must('DELETE', path);
    await nothingLeft();
  });
});

describe('stopping', () => {
  it('in the middle leaves nothing behind', async () => {
    const rows = Array.from({ length: 30_000 }, (_, at) => `Name ${at},${at}`).join('\n');
    for (const waitFor of ['reading', 'records'] as const) {
      const { path } = await steps.begin({ 'many.csv': `Name,No\n${rows}\n` });
      const { id } = await steps.must('POST', `${path}/start`, {}) as MoveState;
      for (;;) { const { phase, status } = await steps.must('GET', `/moves/${id}`) as MoveState; if (phase === waitFor || !['waiting', 'running'].includes(status)) break; }
      await steps.must('POST', `/moves/${id}/stop`);
      expect((await steps.over(id)).status, waitFor).toBe('stopped');
      await running.parts.moving.settled();
      await nothingLeft();
    }
  });
});
