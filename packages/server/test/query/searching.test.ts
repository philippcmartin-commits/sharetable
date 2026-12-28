import { cellText, mayContain, newId } from '@sharetable/shared';
import type { CellContext, Field, StoredCell } from '@sharetable/shared';
import { expect, it } from 'vitest';

const field = (type: string, options: object = {}): Field => ({ id: newId('field'), tableId: newId('table'), name: type, description: '', type, options }) as unknown as Field;
const known = new Map<string, Field>();
const context = { timeZone: 'Europe/Berlin', field: (id: string) => known.get(id), user: () => null, linkName: () => 'Name', file: () => null } as unknown as CellContext;
const result = (type: string, more: object = {}) => field('formula', { formula: '1', result: type, timeZone: 'UTC', ...more });
const lookupOf = (target: Field): Field => { known.set(target.id, target); return field('lookup', { linkFieldId: newId('field'), targetFieldId: target.id }); };

const NUMBERS = [0, 7, -12.345, 1.005, 0.07, 1e21, -1e25, 1e-9, 123456789.5, 86399.96];
const DAYS = ['2026-12-05', '0099-01-02', '+012026-03-04', '-000044-03-15'];
const MOMENTS = ['2026-12-05T23:59:01.000Z', '1969-03-04T00:00:00.500Z', '9999-12-31T12:00:00.000Z'];
const all: [Field, readonly StoredCell[]][] = [
  ...['number', 'percent', 'rating', 'count', 'autonumber'].map((type) => [field(type, { precision: 3 }), NUMBERS] as [Field, number[]]),
  [field('currency', { symbol: 'CHF ', precision: 2 }), NUMBERS],
  ...['h:mm', 'h:mm:ss', 'h:mm:ss.S'].map((format) => [field('duration', { format }), NUMBERS] as [Field, number[]]),
  [field('checkbox'), [true, false]],
  ...['iso', 'us', 'european', 'friendly', 'local'].map((format) => [field('date', { format }), DAYS] as [Field, string[]]),
  ...['iso', 'us', 'european', 'friendly', 'local'].flatMap((format) => [true, false].map((hour12) => [field('dateTime', { format, hour12, timeZone: null }), MOMENTS] as [Field, string[]])),
  ...[true, false].map((withTime) => [field('createdTime', { withTime }), MOMENTS] as [Field, string[]]),
  [result('number'), NUMBERS], [result('number', { format: { type: 'currency', options: { symbol: '€', precision: 2 } } }), NUMBERS], [result('date'), DAYS], [result('dateTime'), MOMENTS], [result('checkbox'), [true]],
  [field('text'), ['Any wörd 🙂']],
];

it('every part of what a cell shows can be found, whatever the type of its field', () => {
  for (const [one, cells] of all) {
    for (const cell of [...cells, { error: 'x', message: 'y' } as unknown as StoredCell]) {
      const text = cellText(one, cell, context).toLowerCase();
      for (let at = 0; at < text.length; at += 1) expect(mayContain(one, text.slice(at, at + 5), context), `${one.type}: ${text}`).toBe(true);
    }
    const looked = lookupOf(one);
    const text = cellText(looked, [cells[0], cells.at(-1)].map((value) => ({ recordId: newId('record'), value })) as unknown as StoredCell, context).toLowerCase();
    expect(text).not.toBe('');
    expect(mayContain(looked, text, context), `lookup of ${one.type}: ${text}`).toBe(true);
  }
});
it('a word is not looked for in numbers and dates', () => {
  for (const type of ['number', 'percent', 'createdTime']) expect(mayContain(field(type, { precision: 0 }), 'harbour', context)).toBe(false);
  expect(mayContain(lookupOf(field('number')), 'harbour', context)).toBe(false);
  expect(mayContain(field('date', { format: 'friendly' }), 'march', context)).toBe(true);
});
