import { describe, expect, it } from 'vitest';
import { ENGLISH, speakAs } from '@sharetable/shared';
import type { ApiRecord, Field, Id, StoredCell } from '@sharetable/shared';
import { plainNumber } from '../../src/data/cells/fullText.ts';
import { shownText } from '../../src/data/exports/shown.ts';
import { exportText } from '../../src/data/exports/values.ts';
import { convertToCell } from '../../src/data/cells/convert.ts';
import type { CellContext } from '../../src/data/cells/context.ts';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';
import type { Gate } from '../../src/data/gate.ts';
import { inLanguage } from '../../src/language/inLanguage.ts';
import { look, notSecret } from '../query/fixture.ts';
import { c, options, p, t, tables, users, where } from '../records/fixture.ts';
import { ada, addField, exportWorld, exporter, withFields } from './fixture.ts';

const { projects, tasks, contracts } = tables;
const context = { field: () => undefined, linkName: () => '', user: () => undefined, file: () => undefined, timeZone: 'Europe/Berlin' } satisfies CellContext;
const field = (type: string, settings: unknown = {}) => ({ id: 'fldX', tableId: 'tblX', name: 'F', description: '', type, options: settings }) as unknown as Field;

/** What `queryRecords` gave, as text, worked out from the answer alone. */
function asText(value: unknown): string {
  if (value === null || value === false) return '';
  if (value === true) return 'checked';
  if (Array.isArray(value)) return value.map(asText).join(', ');
  if (typeof value === 'object') { const one = value as Record<string, unknown>; return asText('linkedRecordId' in one ? one['value'] : one['name'] ?? one['filename']); }
  return String(value).replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d):.*Z$/, '$1 $2');
}

describe('the file has what the person sees', () => {
  it.each([['everything', exporter()], ['no secrets, no budget', exporter({ userId: users.ben, rows: notSecret, fields: { [p.budget]: 'hidden', [p.team]: 'hidden' } })]] as [string, Gate][])('%s: every value as in queryRecords', async (_, who) => {
    const w = exportWorld();
    const pick = <T>(list: readonly T[], at: number): T => list[at % list.length] as T;
    const words = ['Paint', 'a secret', 'x, "y" z', 'Émile 東京 🏠', 'secret door', '100%'];
    const jobs = w.create(tasks, ...Array.from({ length: 25 }, (_, at) => ({ [t.title]: pick(words, at) })));
    const houses = w.create(projects, ...Array.from({ length: 60 }, (_, at) => ({
      [p.name]: at % 7 === 0 ? null : `${pick(words, at * 5)} ${at}`, [p.status]: pick([options.open, options.done, null], at), [p.tags]: pick([[options.open, options.done], null], at),
      [p.budget]: pick([1.5, -20, null, 1234567.891], at), [p.owner]: pick([users.ada, null], at), [p.team]: [users.ada, users.ben],
    })));
    w.create(contracts, ...houses.slice(0, 9).map((house, at) => ({ [c.title]: `C${at}`, [c.project]: [house] })));
    updateRecords(w.store, w.all, { tableId: tasks, records: jobs.map((id, at) => ({ id, fields: { [t.project]: [pick(houses, at * 3)], [t.mentions]: [pick(houses, at), pick(houses, at + 1)] } })) });
    w.db.prepare("INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES ('attAAAAAAAAAAAAAA', ?, ?, 's', 'plan, new.pdf', 'application/pdf', 7, 'h', 't')").run(houses[1] ?? '', p.files);
    w.update(projects, houses[1] ?? 'recX', { [p.files]: ['attAAAAAAAAAAAAAA'] });
    const view = w.view(projects, { sort: [{ fieldId: p.status, direction: 'desc' }, { fieldId: p.name, direction: 'asc' }], filter: where(p.name, 'doesNotContain', 'Paint 3'), fields: [{ fieldId: p.tasks, hidden: false }, { fieldId: p.owner, hidden: true }, { fieldId: p.name, hidden: false }] });
    for (const viewId of [undefined, view]) {
      const { records } = await w.query(who, projects, { pageSize: 1000, namesInAnswer: true, ...(viewId ? { viewId } : {}) });
      const [header = [], ...lines] = await w.table(who, viewId ? { viewId } : {});
      expect(header).toEqual(Object.keys((records[0] as ApiRecord).fields));
      expect(lines).toEqual(records.map((record) => Object.values(record.fields).map(asText)));
      expect(lines.length).toBeGreaterThan(20);
      expect(header.slice(0, 2)).toEqual(viewId ? ['tasks', 'name'] : ['name', 'status']);
      expect(header.includes('owner')).toBe(!viewId);
      const all = JSON.stringify([header, lines]);
      expect([all.includes('secret'), header.includes('budget'), header.includes('team')]).toEqual(Array(3).fill(who.userId === users.ada));
      expect(all).toContain('plan, new.pdf');
    }
  });
  it('two people export the same table at the same time and get their own', async () => {
    const w = exportWorld();
    const [open, hidden] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'secret job' });
    w.create(projects, { [p.name]: 'House', [p.budget]: 5, [p.tasks]: [open, hidden] }, { [p.name]: 'secret house' });
    const limited = exporter({ userId: users.ben, rows: notSecret, fields: { [p.budget]: 'hidden' } });
    const ids = [w.begin(ada), w.begin(limited)] as const;
    await w.exports.settled();
    const [mine, theirs] = [await w.text(ids[0]), await w.text(ids[1], limited)];
    expect(mine).toMatch(/secret house/);
    expect(mine).toContain('"Dig, secret job"');
    expect(theirs).toContain('House');
    expect(theirs).not.toMatch(/secret|budget/);
    expect(w.results.map((result) => 'records' in result && result.records).sort()).toEqual([1, 2]);
  });
  it('linked records keep their place without a name where the names are hidden', async () => {
    const w = exportWorld();
    const [job] = w.create(tasks, { [t.title]: 'Quiet' });
    w.create(projects, { [p.name]: 'House', [p.tasks]: [job] });
    const text = JSON.stringify(await w.table(exporter({ links: { [tasks]: { recordFilters: null, nameReadable: false } }, fields: { [look.taskTitles]: 'hidden', [look.taskMentions]: 'hidden' } })));
    expect(text).toContain('House');
    expect(text).not.toContain('Quiet');
  });
  it('an empty table gives the header alone', async () => {
    const w = exportWorld();
    const lines = await w.table();
    expect(lines).toHaveLength(1);
    expect(w.results).toMatchObject([{ records: 0, viewId: null }]);
  });
  it('a record deleted, hidden or changed after the start is left out or as it is now', async () => {
    const w = exportWorld();
    const [gone = 'recX', hidden = 'recX', renamed = 'recX'] = w.create(projects, { [p.name]: 'Gone' }, { [p.name]: 'Open' }, { [p.name]: 'Before' }, { [p.name]: 'Stays' });
    const who = exporter({ rows: notSecret });
    let calls = 0;
    const id = w.begin(() => {
      calls += 1;
      if (calls === 2) { w.update(projects, hidden, { [p.name]: 'secret' }); w.update(projects, renamed, { [p.name]: 'After' }); w.db.prepare("UPDATE records SET deleted_at = 't' WHERE id = ?").run(gone); w.store.memory.commit(w.store.memory.schema(w.store.memory.baseOf(projects) ?? 'appX') as never, [{ tableId: projects, id: gone, record: null }]); }
      return who;
    });
    await w.exports.settled();
    expect((await w.text(id, who)).split('\r\n').slice(1, -1).map((line) => line.split(',')[0])).toEqual(['After', 'Stays']);
    expect(w.results).toMatchObject([{ records: 2 }]);
  });
});

describe('texts', () => {
  it('that a spreadsheet would run are marked, also in names of fields, linked records and files, unless switched off', async () => {
    const w = exportWorld();
    const evil = addField(w, '=HYPERLINK("http://x","y")', 'text', {});
    const [job] = w.create(tasks, { [t.title]: '@SUM(1)' });
    w.create(projects, { [p.name]: '=1+1', [p.tasks]: [job], [p.budget]: -5 }, { [p.name]: '-2+3' }, { [p.name]: ' +cmd' });
    const who = withFields(ada, evil);
    const [header = [], ...lines] = await w.table(who);
    const column = (name: string) => lines.map((line) => line[header.indexOf(name)]);
    expect(header).toContain(`'=HYPERLINK("http://x","y")`);
    expect([column('name'), column('tasks'), column('budget')]).toEqual([["'=1+1", "'-2+3", "' +cmd"], ["'@SUM(1)", '', ''], ['-5', '', '']]);
    const [plain = [], first = []] = await w.table(who, { markFormulas: false });
    expect([plain.includes('=HYPERLINK("http://x","y")'), first[0]]).toEqual([true, '=1+1']);
  });
  it('with commas, quotes, line breaks, spaces at the ends and other scripts come back exactly', async () => {
    const w = exportWorld();
    const texts = ['a,b', '"', 'say ""no""', 'one\ntwo\r\nthree\r', '  spaces  ', 'a;b\tc', '売上 Ünïcödé 🏠 עברית', ',",\n"'];
    w.create(tasks, ...texts.map((text) => ({ [t.notes]: text })));
    const [header = [], ...lines] = await w.table(ada, { tableId: tasks });
    expect(lines.map((line) => line[header.indexOf('notes')])).toEqual(texts);
    expect(lines.every((line) => line.length === header.length)).toBe(true);
  });
  it('has semicolons if asked for, and as shown the numbers and days in the language of the person', async () => {
    const w = exportWorld();
    const paid = addField(w, 'paid', 'currency', { precision: 2, symbol: '€' });
    const day = addField(w, 'day', 'date', { format: 'friendly' });
    const who = withFields(ada, paid, day);
    createRecords(w.store, withFields(w.all, paid, day), { tableId: projects, records: [{ fields: { [p.name]: 'x; y, z', [paid]: 1234.567, [day]: '2026-12-25' } }, { fields: { [p.name]: 'Back', [paid]: -20 } }] });
    const asked = async (wishes: object): Promise<unknown[]> => {
      const [header = [], ...lines] = await inLanguage('de', () => w.table(who, wishes));
      return lines.map((line) => ['name', 'paid', 'day'].map((name) => line[header.indexOf(name)]?.replace(/\s/g, ' ')));
    };
    expect(await asked({ separator: ';' })).toEqual([['x; y, z', '1234.567', 'December 25, 2026'], ['Back', '-20', '']]);
    expect(await asked({ separator: ';', asShown: true })).toEqual([['x; y, z', '1234,57 €', '25. Dezember 2026'], ['Back', '-20,00 €', '']]);
  });
  it.each([['en', '€1234.50', '-€0.10', '7.0%', '2.5', '0.0000001'], ['de', '1234,50 €', '-0,10 €', '7,0 %', '2,5', '0,0000001'], ['fr', '1234,50 €', '-0,10 €', '7,0 %', '2,5', '0,0000001']] as const)('as shown in %s', (language, ...expected) => {
    const money = field('currency', { precision: 2, symbol: '€' });
    const free = field('formula', { result: 'number' });
    const texts = [[money, 1234.5], [money, -0.1], [field('percent', { precision: 1 }), 0.07], [free, 2.5], [free, 0.0000001]] as const;
    expect(inLanguage(language, () => texts.map(([one, value]) => shownText(one, value, context)))).toEqual(expected);
    expect(inLanguage(language, () => [shownText(money, null, context), shownText(field('number', { precision: 0 }), -0.2, context)])).toEqual(['', '0']);
    expect(shownText(field('date', { format: 'us' }), '2026-12-25', context)).toBe('12/25/2026');
  });
  it('dates have the format and the time zone of the field', () => {
    const at = '2026-12-31T23:30:00.000Z';
    expect(exportText(field('dateTime', { format: 'european', hour12: false, timeZone: null }), at, context)).toBe('1/1/2027 00:30');
    expect(exportText(field('dateTime', { format: 'us', hour12: true, timeZone: 'America/New_York' }), at, context)).toBe('12/31/2026 6:30pm');
    expect(exportText(field('date', { format: 'friendly' }), '2026-12-25', context)).toBe('December 25, 2026');
    // Also for somebody who sees "25. Dezember 2026" in the table: a file is the same whoever makes it.
    speakAs(() => ({ language: 'de', locale: 'de', words: {} }));
    try { expect(exportText(field('date', { format: 'friendly' }), '2026-12-25', context)).toBe('December 25, 2026'); } finally { speakAs(() => ENGLISH); }
    expect(exportText(field('formula', { formula: '', result: 'dateTime', timeZone: 'Asia/Tokyo' }), at, context)).toBe('2027-01-01 08:30');
  });
});

describe('numbers', () => {
  it.each<[string, unknown, StoredCell, string]>([
    ['number', { precision: 0, allowNegative: true }, 1.2345, '1.2345'], ['number', { precision: 2, allowNegative: true }, -1e-7, '-0.0000001'], ['currency', { precision: 2, symbol: '€' }, -1234567.5, '-1234567.5'],
    ['percent', { precision: 0 }, 0.07, '7%'], ['percent', { precision: 0 }, 0.1234, '12.34%'], ['duration', { format: 'h:mm' }, 5400, '1:30'], ['duration', { format: 'h:mm' }, 5415, '1:30:15'],
    ['duration', { format: 'h:mm:ss' }, 5400, '1:30:00'], ['duration', { format: 'h:mm:ss' }, -61.5, '-0:01:01.5'], ['number', { precision: 2, allowNegative: true }, 0, '0'], ['rating', { max: 5 }, 3, '3'],
  ])('%s %j %d is %s and comes back the same through an import', (type, settings, value, text) => {
    const one = field(type, settings);
    expect(exportText(one, value, context)).toBe(text);
    expect(convertToCell(one, text, context, { user: () => null, record: () => null })).toEqual({ cell: value });
  });
  it.each([[1e21, `1${'0'.repeat(21)}`], [1.5e-9, '0.0000000015'], [-1.25e22, `-125${'0'.repeat(20)}`], [Number.MIN_VALUE, `0.${'0'.repeat(323)}5`], [123.456, '123.456'], [1e-6, '0.000001']])('%d is written out as %s', (value, text) => {
    expect(plainNumber(value)).toBe(text);
    expect(Number(text)).toBe(value);
  });
  it('a lookup, a formula and an error', () => {
    const target = field('currency', { precision: 0, symbol: '$' });
    const items = [{ recordId: 'recA' as Id<'record'>, value: 1.25 }, { recordId: 'recB' as Id<'record'>, value: 3 }];
    expect(exportText(field('lookup', { linkFieldId: 'fldL', targetFieldId: 'fldT', filter: null }), items, { ...context, field: () => target })).toBe('1.25, 3');
    expect(exportText(field('formula', { formula: '', result: 'number', timeZone: 'UTC' }), 1e-8, context)).toBe('0.00000001');
    expect(exportText(field('formula', { formula: '', result: 'number', timeZone: 'UTC' }), { error: 'DIV_ZERO', message: 'x' }, context)).toBe('#ERROR');
    expect([exportText(field('count'), null, context), exportText(field('number', { precision: 0 }), null, context)]).toEqual(['0', '']);
  });
});

it.each([['Q1/Q2: "Plan" <a>\\b', 'Q1-Q2- -Plan- -a--b 2026-12-26.csv'], ['売上 🏠', '売上 🏠 2026-12-26.csv'], ['..', '.. 2026-12-26.csv'], ['x'.repeat(255), `${'x'.repeat(100)} 2026-12-26.csv`], ['a\u202eb\n', 'ab 2026-12-26.csv']])('the file of a view called %j is %s', (name, filename) => {
  const w = exportWorld();
  w.clock.ms = Date.parse('2026-12-25T23:30:00Z');
  w.db.exec("UPDATE bases SET time_zone = 'Europe/Berlin'");
  const viewId = w.view(projects, {});
  w.db.prepare('UPDATE views SET name = ? WHERE id = ?').run(name, viewId);
  expect(w.state(w.begin(ada, { viewId })).filename).toBe(filename);
  return w.exports.settled();
});
it('without a view the table gives the name, and buttons are no columns', async () => {
  const w = exportWorld();
  const button = addField(w, 'Press', 'button', { label: 'x', color: 'blue', automationId: null });
  const id = w.begin(withFields(ada, button));
  expect(w.state(id, withFields(ada, button)).filename).toBe('Table 0 2026-12-25.csv');
  await w.exports.settled();
  expect(await w.text(id, withFields(ada, button))).not.toContain('Press');
});
