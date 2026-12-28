import { describe, expect, it } from 'vitest';
import type { BaseDescription, ChartGroup, FieldDescription } from '@sharetable/shared';
import { groupFilter, openField } from '../../src/interfaces/dashboard/groupFilter.ts';
import type { Chart } from '../../src/interfaces/dashboard/groupFilter.ts';

const field = (type: string, options: object = {}) => ({ id: 'fldA', name: 'A', type, options }) as unknown as FieldDescription;
const group = (key: ChartGroup['key'], more: object = {}): ChartGroup => ({ key, name: '', color: null, ...more });
const filter = (one: ChartGroup, of: FieldDescription, interval: Chart['interval'] = null) => groupFilter(one, of, interval, { timeZone: 'Europe/Berlin', tables: [{ id: 'tblA', fields: [of] }] } as unknown as BaseDescription);
const day = (date: string) => ({ mode: 'exactDate', date, timeZone: 'Europe/Berlin' });
const on = (operator: string, value?: unknown) => ({ fieldId: 'fldA', operator, ...(value === undefined ? {} : { value }) });

describe('from a group of a chart to its records', () => {
  it('asks for the value of the group', () => {
    expect(filter(group('selA'), field('singleSelect', { options: [] }))).toEqual([on('is', 'selA')]);
    expect(filter(group('selA'), field('multiSelect', { options: [] }))).toEqual([on('hasAnyOf', ['selA'])]);
    expect(filter(group('recA'), field('link', { tableId: 'tblB' }))).toEqual([on('hasAnyOf', ['recA'])]);
    expect(filter(group(3), field('number', { precision: 0 }))).toEqual([on('is', 3)]);
    expect(filter(group(false), field('checkbox'))).toEqual([on('is', false)]);
  });
  it('asks a lookup for what it shows, also if the other table is not there', () => {
    const lookup = (shows: object) => ({ ...field('lookup', { linkFieldId: 'fldL', targetFieldId: 'fldElsewhere', filter: null }), shows }) as FieldDescription;
    expect(filter(group('selA'), lookup(field('multiSelect', { options: [] })))).toEqual([on('hasAnyOf', ['selA'])]);
    expect(filter(group('2026-12-28'), lookup(field('date')), 'day')).toEqual([on('is', day('2026-12-28'))]);
  });
  it('takes both ends of a period, in months of different length', () => {
    expect(filter(group('2028-02-01'), field('date'), 'month')).toEqual([on('gte', day('2028-02-01')), on('lte', day('2028-02-29'))]);
    expect(filter(group('2026-10-01'), field('date'), 'quarter')).toEqual([on('gte', day('2026-10-01')), on('lte', day('2026-12-31'))]);
    expect(filter(group('2026-12-28'), field('dateTime'), 'week')).toEqual([on('gte', day('2026-12-28')), on('lte', day('2027-01-03'))]);
    expect(filter(group('2026-12-28'), field('date'), 'day')).toEqual([on('is', day('2026-12-28'))]);
  });
  it('finds the records without a value', () => {
    expect(filter(group(null), field('date'), 'month')).toEqual([on('isEmpty')]);
    expect(filter(group(null), field('checkbox'))).toBeNull();
  });
  it('says no rather than something wrong', () => {
    expect(filter(group(null, { isRest: true }), field('text'))).toBeNull();
    // The server cuts long texts, so the group stands for more than one value.
    expect(filter(group('x'.repeat(200)), field('text'))).toBeNull();
    expect(filter(group('not a day'), field('date'), 'month')).toBeNull();
  });
  it('is only offered for a field that the page shows', () => {
    const chart = (shown: boolean) => ({ groupBy: 'fldA', source: { fields: [{ fieldId: 'fldA', shown }] } }) as unknown as Chart;
    expect(openField(chart(true), [field('text')])?.id).toBe('fldA');
    expect(openField(chart(false), [field('text')])).toBeNull();
  });
});
