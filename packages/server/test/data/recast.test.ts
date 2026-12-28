import { describe, expect, it } from 'vitest';
import type { Field, Id, StoredCell } from '@sharetable/shared';
import { recast } from '../../src/data/cells/recast.ts';
import { clientLink, context, field, options, tags } from './sample.ts';

const find = { user: () => null, record: () => null };
const text = field('text');
const number = (precision: number) => field('number', { precision, allowNegative: true });
const money = field('currency', { precision: 2, symbol: '€' });
const percent = field('percent', { precision: 0 });
const duration = (format: string) => field('duration', { format });
const time = (format = 'iso', hour12 = false) => field('dateTime', { format, hour12, timeZone: null });
const formula = (result: string) => field('formula', { formula: '', result, timeZone: 'America/New_York' });
const as = (from: Field, to: Field, cell: StoredCell, others: Field[] = []) => recast(from, to, cell, context(others), find);

describe('a value that becomes a text', () => {
  it.each<[Field, StoredCell, string]>([
    // As it looked, where nothing is missing.
    [number(2), 3, '3.00'], [money, -5, '-€5.00'], [percent, 0.07, '7%'], [duration('h:mm'), 5400, '1:30'], [duration('h:mm:ss.S'), -61.5, '-0:01:01.5'], [time(), '2026-12-25T13:30:00.000Z', '2026-12-25 14:30'],
    [tags, [options.open, options.done], 'Open, Done'], [field('checkbox'), true, 'checked'], [field('rating', { max: 5 }), 4, '4'],
    // With everything, where it was rounded.
    [number(0), 3.75, '3.75'], [number(2), 1e-7, '0.0000001'], [money, -5.125, '-€5.125'], [percent, 0.12345, '12.345%'], [duration('h:mm'), 3599, '0:59:59'], [duration('h:mm:ss'), 61.25, '0:01:01.25'],
    [duration('h:mm'), -0.5, '-0:00:00.5'], [duration('h:mm'), 59.999999999999993, '0:01'],
    [time(), '2026-12-25T13:30:15.000Z', '2026-12-25 14:30:15'], [time('us', true), '2026-12-25T13:30:05.040Z', '12/25/2026 2:30:05.040pm'], [formula('dateTime'), '2026-12-25T13:30:15.000Z', '2026-12-25 08:30:15'],
  ])('%o keeps %o as %s', (from, cell, expected) => expect(as(from, text, cell)).toEqual({ cell: expected }));
  it('also through a lookup, and as the name of an option', () => {
    const hours = number(0);
    const lookup = field('lookup', { linkFieldId: clientLink.id, targetFieldId: hours.id, filter: null });
    const cell = [{ recordId: 'recX' as Id<'record'>, value: 1.5 }, { recordId: 'recY' as Id<'record'>, value: 2 }];
    expect(as(lookup, text, cell, [hours])).toEqual({ cell: '1.5, 2' });
    expect(as(hours, tags, 1.5)).toEqual({ cell: null, newOptions: ['1.5'] });
  });
  it('comes back as the same value', () => {
    for (let index = 1; index < 300; index += 1) {
      const value = Number((Math.sin(index) * 10 ** (index % 9)).toPrecision(12));
      const at = new Date(Date.parse('2026-01-01T00:00:00Z') + index * 100_000_007).toISOString();
      const cases: [Field, StoredCell][] = [[number(1), value], [money, value], [percent, value], [duration('h:mm'), value], [time('us', true), at], [time('european'), at], [time('friendly'), at]];
      for (const [from, cell] of cases) {
        const { cell: written } = as(from, text, cell);
        const back = as(text, from, written ?? null).cell;
        if (typeof cell === 'number') expect(back, String(written)).toBeCloseTo(cell, 9 - Math.ceil(Math.log10(Math.abs(cell) + 1))); else expect(back, String(written)).toBe(cell);
      }
    }
  });
});

describe('a value that does not fit whole', () => {
  it('loses its time in a day, and says so unless it was midnight', () => {
    const day = field('date', { format: 'iso' });
    expect(as(time(), day, '2026-12-25T23:30:00.000Z')).toEqual({ cell: '2026-12-26', problem: expect.stringMatching(/time is removed/) });
    expect(as(time(), day, '2026-12-25T23:00:00.000Z')).toEqual({ cell: '2026-12-26' });
    const start = formula('dateTime');
    const lookup = field('lookup', { linkFieldId: clientLink.id, targetFieldId: start.id, filter: null });
    const found = (value: string) => as(lookup, day, [{ recordId: 'recX' as Id<'record'>, value }], [start]);
    // Midnight and the day before in New York.
    expect([found('2026-12-25T05:00:00.000Z'), found('2026-12-25T04:00:00.000Z')]).toEqual([{ cell: '2026-12-25' }, { cell: '2026-12-24', problem: expect.stringMatching(/time/) }]);
  });
  it('is listed for whole numbers and single lines', () => {
    expect(as(number(1), field('rating', { max: 5 }), 3.5)).toEqual({ cell: null, problem: 'Expected a whole number' });
    expect(as(number(1), number(0), 3.5)).toEqual({ cell: 3.5 });
    expect(as(field('longText', { rich: false }), text, 'a\nb')).toEqual({ cell: 'a b', problem: expect.stringMatching(/line breaks/) });
  });
});
