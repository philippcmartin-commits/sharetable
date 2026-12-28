import { expect, test } from 'vitest';
import type { CellLook, ReadCell } from '@sharetable/shared';
import { textOf } from '../../src/api/values.ts';

const REC = 'recAAAAAAAAAAAAAA';
test.each<[string, CellLook, ReadCell, string]>([
  ['nothing', { as: 'text' }, null, ''], ['text', { as: 'text' }, 'A', 'A'], ['a number as it is', { as: 'number', precision: null }, 1.25, '1.25'], ['a number with places', { as: 'number', precision: 1 }, 2, '2.0'],
  ['money below zero', { as: 'currency', symbol: '€', precision: 2 }, -3, '-€3.00'], ['nothing owed', { as: 'currency', symbol: '€', precision: 2 }, 0, '€0.00'], ['percent', { as: 'percent', precision: 0 }, 0.29, '29%'], ['ticked', { as: 'checkbox' }, true, '✓'],
  ['a day', { as: 'date', format: 'european' }, '2026-12-05', '5/12/2026'], ['a day in another order', { as: 'date', format: 'us' }, '2026-12-05', '12/5/2026'],
  ['a time, which is the next day there', { as: 'dateTime', format: 'iso', hour12: false, timeZone: 'Asia/Tokyo' }, '2026-12-05T20:30:00.000Z', '2026-12-06 05:30'],
  ['a time with am and pm', { as: 'dateTime', format: 'iso', hour12: true, timeZone: 'UTC' }, '2026-12-05T00:05:00.000Z', '2026-12-05 12:05am'],
  ['several options', { as: 'option' }, [{ id: 'sel1', name: 'A', color: 'red' }, { id: 'sel2', name: 'B', color: 'blue' }], 'A, B'], ['a formula that failed', { as: 'number', precision: 0 }, { error: '#ERROR' } as never, '#ERROR'],
  ['a lookup of a lookup', { as: 'text' }, [{ linkedRecordId: REC, value: [{ linkedRecordId: REC, value: 'deep' }] }, { linkedRecordId: REC, value: null }] as never, 'deep'],
])('%s', (_, look, value, text) => {
  expect(textOf({ look }, value)).toBe(text);
});
