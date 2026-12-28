import { beforeAll, describe, expect, it } from 'vitest';
import type { CsvFile, LeftOut } from '@sharetable/shared';
import { dataFolder, firstAdmin, startIn } from '../../app/client.ts';
import { wizard } from '../files/importing.ts';
import type { Sent } from '../files/importing.ts';

/** What stands in a file arrives as it was, or somebody is asked before, or the report says what is different. */
let steps: ReturnType<typeof wizard>;
beforeAll(async () => {
  const { ada, workspaceId } = await firstAdmin(await startIn(dataFolder()));
  steps = wizard(ada, workspaceId);
}, 30_000);

type Column = CsvFile['columns'][number];
/** One file in, a base out. `change`: what a person says about each column. Without it nobody was asked. */
async function moved(content: Sent, change?: (column: Column) => object) {
  const { path, files } = await steps.begin({ 'T.csv': content });
  const look = files[0] as CsvFile;
  const tables = change && [{ file: 1, name: 'T', columns: look.columns.map((column) => {
    const { source, name, type, decimal, dayFirst } = column;
    return { source, name, type, decimal, dayFirst, ...change(column) };
  }) }];
  const { baseId } = await steps.start(path, { timeZone: 'Europe/Berlin', ...(tables ? { tables } : {}) });
  const { left } = await steps.report(baseId!);
  const { types, records } = (await steps.content(baseId!))['T']!;
  const { tables: [table] } = await steps.must('GET', `/bases/${baseId}`);
  return { look, types, records, left: left as LeftOut[], precision: Object.fromEntries(table.fields.map((field: any) => [field.name, field.options.precision])) };
}
const types = ({ look }: { look: CsvFile }): string[] => look.columns.map(({ type }) => type);
const column = (name: string, values: readonly string[], separator = ','): string => `Name${separator}${name}\n${values.map((value, at) => `n${at}${separator}${value}`).join('\n')}\n`;

describe('numbers with one sign and three digits after it', () => {
  const file = column('Lat', ['52.520', '48.137'], ';');
  it('are asked about, and read as the person says', async () => {
    const [point, comma] = [await moved(file, () => ({ decimal: '.' })), await moved(file, () => ({ decimal: ',' }))];
    expect(point.look.columns[1]).toMatchObject({ type: 'number', decimal: ',', openNumber: { example: '52.520', others: null } });
    expect(point.look.columns[0]!.openNumber).toBeNull();
    expect([point.records.map(({ Lat }) => Lat), point.precision['Lat']]).toEqual([[52.52, 48.137], 3]);
    expect([comma.records.map(({ Lat }) => Lat), comma.precision['Lat']]).toEqual([[52520, 48137], 0]);
  });
  it('stay text if nobody was asked, as days do that can be two', async () => {
    const { records, left } = await moved('Name;Lat;Day\na;52.520;01/02/2026\n');
    expect(records).toEqual([{ Name: 'a', Lat: '52.520', Day: '01/02/2026' }]);
    expect(left.map(({ where, how }) => [where, how])).toEqual([['T / Lat', 'changed'], ['T / Day', 'changed']]);
  });
  it('get a proposal from the other columns, and no question if their own column tells', async () => {
    const { look } = await moved('Name;Lat;Price;Kg\na;52.520;1.5;2.125\nb;48.137;2.25;1.5\n');
    expect(look.columns.map(({ openNumber, decimal }) => [openNumber, decimal]).slice(1)).toEqual([[{ example: '52.520', others: '.' }, '.'], [null, '.'], [null, '.']]);
  });
});
describe('digits', () => {
  it('in groups stay text, because they can be an address or a phone number', async () => {
    const { records, left } = await moved('Name,IP,Phone\na,192.168.100.200,301 234 567\nb,192.168.100.201,301 234 568\n');
    expect(records[0]).toEqual({ Name: 'a', IP: '192.168.100.200', Phone: '301 234 567' });
    expect(left).toEqual([]);
  });
  it('that a number can’t keep are told, if somebody picks one', async () => {
    const { look, left } = await moved(column('Card', ['12345678901234567890', '007', '12345']), ({ source }) => (source === 1 ? { type: 'number' } : {}));
    expect(look.columns[1]!.type).toBe('text');
    expect(left).toEqual([
      expect.objectContaining({ where: 'T / Card', what: 'value', how: 'changed', count: 1, original: 'Row 2: 12345678901234567890' }),
      expect.objectContaining({ where: 'T / Card', what: 'value', how: 'changed', count: 1, original: 'Row 3: 007' }),
    ]);
  });
  it('0 and 1 are numbers, unless the name says yes and no', async () => {
    const { records, look } = await moved('Name,Goals,Is open\na,0,0\nb,1,1\nc,,\nd,1,1\n');
    expect(types({ look })).toEqual(['text', 'number', 'checkbox']);
    expect(records.map(({ Goals }) => Goals)).toEqual([0, 1, undefined, 1]);
  });
});
it('a checkbox that is empty where others say no is told', async () => {
  expect((await moved(column('Ok', ['yes', 'no', '', '']))).left).toEqual([expect.objectContaining({ where: 'T / Ok', how: 'changed', count: 2 })]);
  expect((await moved(column('Ok', ['x', '', 'x']))).left).toEqual([]);
});
describe('quotation marks', () => {
  it('that never close are told with their line, before and after', async () => {
    const { look, left } = await moved('Name,Size\na,"5 inch\nb,x\nc,y\n');
    expect(look.notes).toEqual([expect.stringContaining('begins in line 2')]);
    expect(left).toContainEqual(expect.objectContaining({ where: 'T', how: 'changed', why: look.notes[0] }));
  });
  it('with text directly behind them are told', async () => {
    const { look } = await moved('Name,Size\na,"5 inch\nb,"6 inch\nc,y\n');
    expect(look.notes).toEqual([expect.stringContaining('closing quotation mark')]);
    expect((await moved('Name,Size\na,"5"" inch"\n')).look.notes).toEqual([]);
  });
});
describe('times', () => {
  it('with more digits are cut to milliseconds, and that is said once', async () => {
    const { records, left } = await moved(column('At', Array.from({ length: 120 }, (_, at) => `2026-01-02 10:00:${String(at % 60).padStart(2, '0')}.123456`)));
    expect(records[0]!['At']).toBe('2026-01-02T09:00:00.123Z');
    expect(records.every(({ At }) => At !== undefined)).toBe(true);
    expect(left).toEqual([expect.objectContaining({ where: 'T / At', how: 'changed', count: 120 })]);
  });
  it('that the clocks skip or show twice are told', async () => {
    const { records, left } = await moved(column('At', ['2026-03-29 02:30', '2026-10-25 02:30', '2026-05-01 02:30']));
    expect(records.map(({ At }) => At)).toEqual(['2026-03-29T01:30:00.000Z', '2026-10-25T00:30:00.000Z', '2026-05-01T00:30:00.000Z']);
    expect(left.map(({ count, original }) => [count, original])).toEqual([[1, 'Row 2: 2026-03-29 02:30'], [1, 'Row 3: 2026-10-25 02:30']]);
  });
});
describe('text', () => {
  it('that differs only in capitals becomes one choice, and that is told', async () => {
    const { records, left } = await moved(column('State', Array.from({ length: 30 }, (_, at) => ['Open', 'open', 'Done'][at % 3]!)));
    expect(records[1]!['State']).toBe('Open');
    expect(left).toEqual([expect.objectContaining({ where: 'T / State', count: 10, original: expect.stringContaining('Row 3: open → Open') })]);
  });
  it('with line breaks is long text, and if somebody picks text it is told', async () => {
    const file = column('Note', ['"a\nb"', '"a\nb"', '"a\nb"']);
    const { look, records, left } = await moved(file);
    expect([types({ look }), records[0]!['Note'], left]).toEqual([['text', 'longText'], 'a\nb', []]);
    expect((await moved(file, () => ({ type: 'text' }))).left).toEqual([expect.objectContaining({ where: 'T / Note', how: 'changed', count: 3 })]);
  });
  it('stays UTF-8 if one sign is broken', async () => {
    const { look, records, left } = await moved(Buffer.concat([Buffer.from('Name,City\nMüller,Köln\nWeiß,'), Buffer.from([0xe9]), Buffer.from('x\nŻółw,Ulm\n')]));
    expect([look.encoding, records[0], records[1]]).toEqual(['utf8', { Name: 'Müller', City: 'Köln' }, { Name: 'Weiß', City: '\ufffdx' }]);
    expect(look.notes).toEqual([expect.stringContaining('One character')]);
    expect(left).toContainEqual(expect.objectContaining({ where: 'T', why: look.notes[0] }));
  });
  it('a first line that only names the separator is no header', async () => {
    const { look, records } = await moved('sep=;\r\nName;City, Country\r\na;b\r\n');
    expect([look.separator, look.rows, records]).toEqual([';', 1, [{ Name: 'a', 'City, Country': 'b' }]]);
  });
});
