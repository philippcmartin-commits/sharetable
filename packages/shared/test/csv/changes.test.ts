import { describe, expect, it } from 'vitest';
import { ColumnChanges } from '../../src/csv/changes.ts';
import type { FieldType } from '../../src/model/fields.ts';

const [dot, comma] = [{ decimal: '.', dayFirst: null }, { decimal: ',', dayFirst: true }] as const;
/** What is said about the values, as reason, count and examples. */
function said(type: FieldType, values: readonly string[], more: Partial<ConstructorParameters<typeof ColumnChanges>[0]> = {}): [string, number, string[]][] {
  const changes = new ColumnChanges({ type, writing: dot, timeZone: 'Europe/Berlin', ...more });
  values.forEach((value, at) => { changes.add(value, at + 2); });
  return changes.found.map(({ why, count, examples }) => [why, count, examples.map(({ row, value }) => `${row}: ${value}`)]);
}

describe('what becomes different in a column', () => {
  it('digits that a number can’t keep, and zeros at the front', () => {
    expect(said('number', ['12345678901234567890', '9007199254740993', '1234567890123456', '0.1', '-12.50', '100000000000000000000000', '7', '', '0', '0.05'])).toEqual([[expect.stringContaining('digits'), 2, ['2: 12345678901234567890', '3: 9007199254740993']]]);
    expect(said('number', ['1.234.567.890.123.456.789,5'], { writing: comma })).toHaveLength(1);
    expect(said('number', ['007', '01.5', '0', '0.5', '-0.5'])).toEqual([[expect.stringContaining('zeros'), 2, ['2: 007', '3: 01.5']]]);
    expect(said('currency', ['€ 12345678901234567890', '€ 12.50'])).toHaveLength(1);
    expect(said('text', ['12345678901234567890', '007'])).toEqual([]);
  });
  it('line breaks in text of one line', () => {
    expect(said('text', ['a', 'b\nc', 'd\r\ne'])).toEqual([[expect.stringContaining('line breaks'), 2, ['3: b\nc', '4: d\r\ne']]]);
    expect(said('longText', ['b\nc'])).toEqual([]);
  });
  it('what is smaller than a millisecond, unless it is nothing', () => {
    expect(said('dateTime', ['2026-01-02 10:00:00.123456', '2026-01-02 10:00:00.123000', '2026-01-02T10:00:00.1Z'])).toEqual([[expect.stringContaining('thousandth'), 1, ['2: 2026-01-02 10:00:00.123456']]]);
  });
  it('times that the clocks leave out, and those that they show twice', () => {
    const values = ['2026-03-29 02:30', '2026-03-29 03:30', '2026-10-25 02:30', '29.03.2026 2:15', '2026-03-29T02:30Z', '2026-10-25T02:30+01:00', '2026-01-02'];
    expect(said('dateTime', values)).toEqual([[expect.stringContaining('forward'), 2, ['2: 2026-03-29 02:30', '5: 29.03.2026 2:15']], [expect.stringContaining('twice'), 1, ['4: 2026-10-25 02:30']]]);
    expect(said('dateTime', values, { timeZone: 'UTC' })).toEqual([]);
    expect(said('date', ['2026-03-29'])).toEqual([]);
  });
  it('choices that differ only in capitals', () => {
    expect(said('singleSelect', ['Open', 'open', 'Done', ' open ', 'OPEN'])).toEqual([[expect.stringContaining('capitals'), 3, ['3: open → Open', '5: open → Open', '6: OPEN → Open']]]);
    expect(said('singleSelect', ['Open', 'open'], { choices: ['open'] })).toEqual([[expect.anything(), 1, ['2: Open → open']]]);
    // Both are there already, so each finds its own.
    expect(said('singleSelect', ['Open', 'open'], { choices: ['open', 'Open'] })).toEqual([]);
  });
  it('no and nothing, if a checkbox has both', () => {
    expect(said('checkbox', ['yes', 'no', '', ' '])).toEqual([[expect.stringContaining('empty'), 2, []]]);
    expect([said('checkbox', ['x', '', 'x']), said('checkbox', ['yes', 'no'])]).toEqual([[], []]);
  });
  it('gives a few examples, and never a whole book', () => {
    const [[, count, examples] = []] = said('text', Array.from({ length: 9 }, () => `${'a'.repeat(5000)}\n`));
    expect([count, examples?.length]).toEqual([9, 5]);
    expect(examples![0]!.length).toBeLessThan(300);
  });
});
