import type { ArrivalReport, LeftOut } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { losesDigits } from '../../../src/moving/baserow/digits.ts';
import type { Invented } from './invented.ts';
import { BY_TOKEN, SIGNED_IN, place } from './moving.ts';
import { f } from './studio.ts';

const it_ = await place();
const { steps } = it_;
const field = (id: number, name: string, type: string, more: object = {}): Record<string, unknown> => ({ id, name, order: id, type, primary: id === 1, ...more });
const number = (places: number) => ({ number_decimal_places: places, number_negative: true });
const list = (fields: Record<string, unknown>[], rows: Record<string, unknown>[], views: Record<string, unknown>[] = []): Invented => ({
  workspace: { id: 3, name: 'Studio' }, database: { id: 50, name: 'Losses' }, users: [],
  tables: [{ id: 1, name: 'List', fields: [field(1, 'Name', 'text'), ...fields], rows: rows.map((row, at) => ({ id: at + 1, order: `${at}`, [f(1)]: `Row ${at + 1}`, ...row })), views }],
});
async function moved(data: Invented, login: object = SIGNED_IN) {
  const server = await it_.baserow(data);
  const state = await it_.start({ address: server.url, login });
  expect(state).toMatchObject({ status: 'ready', problem: null });
  const report: ArrivalReport = await steps.report(state.baseId!);
  return {
    server, report, table: (await steps.must('GET', `/bases/${state.baseId}`)).tables[0], rows: (await steps.content(state.baseId!))['List']!.records,
    about: (where: string): LeftOut[] => report.left.filter((one) => one.where === where), counted: (what: string) => report.counts.find((one) => one.what === what),
  };
}

it.each([
  ['12.50', false], ['-0.10', false], ['0.00', false], ['0012', false], ['1000000000000000000000', false], ['0.0000001', false], ['1234567890.123456', false],
  ['12345678901234567890', true], ['9007199254740993', true], ['0.12345678901234567891', true], ['-1234567890.1234567891', true],
] as const)('%s loses digits as a number: %s', (text, loses) => { expect(losesDigits(text, Number(text))).toBe(loses); });

it('numbers whose digits change are said once for the field, with examples', async () => {
  const { about, rows } = await moved(list([field(2, 'Code', 'number', number(0)), field(3, 'Price', 'number', number(2))], [
    ...['12345678901234567890', '42', '9007199254740993', '11111111111111111111', '22222222222222222222'].map((code) => ({ [f(2)]: code, [f(3)]: '1.50' })),
  ]));
  expect(rows[1]).toMatchObject({ Code: 42, Price: 1.5 });
  const [entry, ...others] = about('List / Code');
  expect(others).toEqual([]);
  expect(entry).toMatchObject({ what: 'value', how: 'changed', count: 4, why: expect.stringContaining('17 digits') });
  expect(JSON.parse(entry!.original!)).toEqual([{ row: 1, there: '12345678901234567890', here: '12345678901234567000' }, { row: 3, there: '9007199254740993', here: '9007199254740992' }, { row: 4, there: '11111111111111111111', here: '11111111111111110000' }]);
  expect(about('List / Price')).toEqual([]);
});

it('results that were empty there are compared, too', async () => {
  const formula = { formula: "field('Hours') * 2", formula_type: 'number', number_decimal_places: 0 };
  const { report } = await moved(list([field(2, 'Hours', 'number', number(0)), field(3, 'Twice', 'formula', formula)], [{ [f(2)]: '4', [f(3)]: '8' }, { [f(2)]: '4' }, { [f(2)]: '5', [f(3)]: '11' }]));
  expect(report.compared).toMatchObject([{ where: 'List / Twice', records: 3, different: 2, examples: [{ there: '', here: '8' }, { there: '11', here: '10' }] }]);
});

it('options whose names had to change are said', async () => {
  const options = [{ id: 1, value: 'Open', color: 'red' }, { id: 2, value: 'open', color: 'blue' }, { id: 3, value: 'x'.repeat(230), color: 'red' }, { id: 4, value: '', color: 'red' }, { id: 5, value: 'Done', color: 'red' }];
  const { about, table } = await moved(list([field(2, 'State', 'single_select', { select_options: options }), field(3, 'Guess', 'ai', { ai_output_type: 'choice', select_options: options.slice(0, 2) }), field(4, 'Fine', 'single_select', { select_options: options.slice(4) })], [{}]));
  expect(table.fields[1].options.options.map(({ name }: { name: string }) => name)).toEqual(['Open', 'open 2', 'x'.repeat(190), 'Without a name', 'Done']);
  expect(about('List / State')).toEqual([expect.objectContaining({ what: 'field', how: 'changed', why: expect.stringMatching(/^3 options .*“open”, “x{60}”, “”$/) })]);
  expect(about('List / Guess').map(({ why }) => why)).toEqual([expect.stringMatching(/^An option .*“open”\. It keeps the last answers/)]);
  expect(about('List / Fine')).toEqual([]);
});

it('line breaks in a text make it a long one, and in an address they are said', async () => {
  const { about, table, rows } = await moved(list([field(2, 'Text', 'text'), field(3, 'Phone', 'phone_number')], [{ [f(2)]: 'One\nTwo', [f(3)]: '1\n2' }, { [f(2)]: 'One' }]));
  expect(table.fields.map(({ type }: { type: string }) => type)).toEqual(['text', 'longText', 'phone']);
  expect(rows[0]).toMatchObject({ Text: 'One\nTwo', Phone: '1 2' });
  expect(about('List / Text')).toEqual([expect.objectContaining({ what: 'field', how: 'changed', original: '{"values":1,"examples":["One\\nTwo"]}' })]);
  expect(about('List / Phone')).toEqual([expect.objectContaining({ what: 'value', how: 'changed', count: 1 })]);
});

it('what a view has too much of, or in another way, is said', async () => {
  const fields = Array.from({ length: 12 }, (_, at) => field(at + 2, `F${at}`, 'text'));
  const by = (count: number, first = 1) => Array.from({ length: count }, (_, at) => ({ id: at, field: first + at, order: 'ASC' }));
  const view = (id: number, name: string, more: object) => ({ id, name, type: 'grid', filter_type: 'AND', filters: [], sortings: [], group_bys: [], ...more });
  const { server, about, table } = await moved(list([...fields, field(20, 'Word', 'password')], [{}], [
    view(1, 'Much', { sortings: by(12), group_bys: by(5), decorations: [{ id: 1, type: 'left_border_color' }] }), view(2, 'Groups', { filter_groups: [{ id: 1, filter_type: 'OR' }] }),
    view(3, 'Gone', { sortings: by(1, 20) }), view(4, 'Fine', { sortings: by(10), group_bys: by(3) }), view(5, 'Lost', { type: 'timeline', sortings: by(12) }),
  ]));
  const said = (name: string) => about(`List / ${name}`).map(({ how, why }) => `${how}: ${why}`);
  expect(said('Much')).toEqual(['changed: It is only sorted by the first 10 of 12 fields', 'changed: It is only grouped by the first 3 of 5 fields', 'changed: The colours of its rows did not come along. Set them again']);
  expect(about('List / Much')[2]!.original).toContain('left_border_color');
  expect(said('Groups')).toEqual([expect.stringMatching(/shows all records/)]);
  expect(said('Gone')).toEqual(['changed: It was also sorted by a field that did not come along']);
  expect(said('Fine')).toEqual([]);
  expect(said('Lost')).toEqual([expect.stringMatching(/^missing/)]);
  expect(table.views.map(({ config }: { config: { sort: unknown[]; group: unknown[] } }) => [config.sort.length, config.group.length])).toEqual([[10, 3], [0, 0], [0, 0], [10, 3]]);
  expect(server.asked.find(({ path }) => path.includes('/views/table/'))?.query.get('include')).toContain('decorations');
});

it('views beyond the limit are counted, and a token knows of none', async () => {
  const views = Array.from({ length: 1002 }, (_, at) => ({ id: at + 1, name: `V${at}`, type: 'form' }));
  const data = list([], [{}], views);
  const { about, counted } = await moved(data);
  expect(about('List')).toEqual([expect.objectContaining({ what: 'view', how: 'missing', count: 2, original: '["V1000","V1001"]' })]);
  expect(counted('views')).toMatchObject({ there: 1002 });
  expect((await moved(data, BY_TOKEN)).counted('views')).toMatchObject({ there: 0 });
}, 30_000);

it('a report that is full says how much had no place', async () => {
  // Each view that can't be rebuilt is an entry of its own.
  const data = list([], [{}]);
  const [table] = data.tables;
  data.tables = Array.from({ length: 11 }, (_, at) => ({ ...table!, id: at + 1, name: `List ${at}`, fields: [field(at + 1, 'Name', 'text', { primary: true })], rows: [], views: Array.from({ length: 1000 }, (__, view) => ({ id: at * 1000 + view + 1, name: `V${view}`, type: 'form' })) }));
  const server = await it_.baserow(data);
  const state = await it_.start({ address: server.url, login: SIGNED_IN });
  const { left, more } = await steps.report(state.baseId!) as ArrivalReport;
  const [last] = left.filter(({ why }) => why === 'There was more than this list can hold');
  expect(left).toHaveLength(10_000);
  // Three that are always said, 11,000 forms, and one place that this sentence takes.
  expect((last?.count ?? 0) + more).toBeGreaterThanOrEqual(11_003 - 9_999);
}, 60_000);
