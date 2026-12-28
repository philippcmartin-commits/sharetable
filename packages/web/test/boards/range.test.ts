import { describe, expect, it } from 'vitest';
import type { ApiRecord, FieldDescription } from '@sharetable/shared';
import { dayOf } from '../../src/boards/dates/days.ts';
import { rangeOf, withoutDate } from '../../src/boards/dates/range.ts';
import { datedBy } from '../../src/boards/dates/spans.ts';
import type { Dated } from '../../src/boards/dates/spans.ts';

const field = (id: string, type: string, options: object) => ({ id, type, options }) as unknown as FieldDescription;
const base = { timeZone: 'Asia/Tokyo', tables: [] };
const fields = [field('fldA', 'date', { format: 'iso' }), field('fldB', 'dateTime', { format: 'iso', hour12: false, timeZone: null })];
const both = datedBy({ startFieldId: 'fldA', endFieldId: 'fldB' }, fields, base) as Dated;
const record = (fldA: string | null, fldB: string | null = null): ApiRecord => ({ id: 'rec1', number: 1, revision: 1, createdAt: '', fields: { fldA, fldB } });
const [first, last] = [dayOf('2026-04-01'), dayOf('2026-04-30')];

describe('the records of some weeks', () => {
  it('asks with the days in the time zone of each field', () => {
    const on = (field_: string, operator: string, date: string, timeZone: string) => ({ field: field_, operator, value: { mode: 'exactDate', date, timeZone } });
    expect(rangeOf(both, first, last).filter).toEqual({ match: 'all', items: [on('fldA', 'lte', '2026-04-30', 'UTC'), { match: 'any', items: [on('fldA', 'gte', '2026-04-01', 'UTC'), on('fldB', 'gte', '2026-04-01', 'Asia/Tokyo')] }] });
    const alone = datedBy({ startFieldId: 'fldB', endFieldId: null }, fields, base) as Dated;
    expect(rangeOf(alone, first, last).filter).toEqual({ match: 'all', items: [on('fldB', 'lte', '2026-04-30', 'Asia/Tokyo'), on('fldB', 'gte', '2026-04-01', 'Asia/Tokyo')] });
  });
  it('knows which changed record can belong to them', () => {
    const { fits } = rangeOf(both, first, last);
    // 14:59 UTC on 31 March is one minute before midnight in Tokyo, 15:01 one minute after it.
    expect([fits(record('2026-03-20', '2026-03-31T14:59:00.000Z')), fits(record('2026-03-20', '2026-03-31T15:01:00.000Z'))]).toEqual([false, true]);
    expect([fits(record('2026-03-31')), fits(record('2026-04-30')), fits(record('2026-05-01')), fits(record(null))]).toEqual([false, true, false, false]);
    expect([fits(record('2026-03-01', '2026-06-01T00:00:00.000Z')), fits(record('2026-04-10', '2026-01-01T00:00:00.000Z'))]).toEqual([true, true]);
  });
  it('finds those without a date apart', () => {
    const { filter, fits } = withoutDate(both);
    expect([filter.items, fits(record(null, '2026-04-10T00:00:00.000Z')), fits(record('2026-04-10'))]).toEqual([[{ field: 'fldA', operator: 'isEmpty' }], true, false]);
  });
});
