import { describe, expect, it } from 'vitest';
import type { BaseDescription, ListGroup, TableDescription } from '@sharetable/shared';
import { dayOf, isoOf } from '../../src/boards/dates/days.ts';
import { partsOf } from '../../src/boards/timeline/groups.ts';
import { layGroups, packed } from '../../src/boards/timeline/lanes.ts';
import { ticksOf } from '../../src/boards/timeline/scales.ts';
import type { Scale, Tick } from '../../src/boards/timeline/scales.ts';

describe('the head of a timeline', () => {
  const ticks = (scale: Scale, first: string, last: string, firstDay = 1) => { const { upper, lower } = ticksOf(scale, dayOf(first), dayOf(last), firstDay); return { upper: upper.map(days), lower: lower.map(days) }; };
  const days = ({ from, to }: Tick) => `${isoOf(from)}/${isoOf(to)}`;
  it('has months above days, and the leap day of 2028', () => {
    expect(ticks('day', '2028-02-28', '2028-03-01')).toEqual({ upper: ['2028-02-01/2028-03-01', '2028-03-01/2028-04-01'], lower: ['2028-02-28/2028-02-29', '2028-02-29/2028-03-01', '2028-03-01/2028-03-02'] });
  });
  it('has weeks that begin where the person says', () => {
    // 1 April 2026 is a Wednesday.
    expect(ticks('week', '2026-04-01', '2026-04-06').lower).toEqual(['2026-03-30/2026-04-06', '2026-04-06/2026-04-13']);
    expect(ticks('week', '2026-04-01', '2026-04-04', 7).lower).toEqual(['2026-03-29/2026-04-05']);
  });
  it('has years above months and quarters', () => {
    expect(ticks('month', '2026-12-31', '2027-01-01')).toEqual({ upper: ['2026-01-01/2027-01-01', '2027-01-01/2028-01-01'], lower: ['2026-12-01/2027-01-01', '2027-01-01/2027-02-01'] });
    expect(ticks('quarter', '2026-05-20', '2026-07-01').lower).toEqual(['2026-04-01/2026-07-01', '2026-07-01/2026-10-01']);
    expect(ticksOf('quarter', dayOf('2026-12-01'), dayOf('2026-12-02'), 1).lower.map(({ label }) => label)).toEqual(['Q4']);
  });
});
describe('the rows of a timeline', () => {
  const item = (id: string, place: number, first: number, last = first) => ({ id, place, span: { first, last } });
  it('put a bar into the first lane that is free', () => {
    // The first ends on day 3, so day 3 is taken and day 4 is free.
    expect(packed([item('a', 0, 1, 3), item('b', 1, 3, 9), item('c', 2, 4, 5), item('d', 3, 5, 6), item('e', 4, 6, 6)])).toEqual([0, 1, 0, 2, 0]);
  });
  it('are as high as the bars of the group need', () => {
    const part = (key: string, start: number, count: number) => ({ key, label: key, hue: undefined, start, count });
    // Lanes are 28 high, with 6 above and below. Place 2 has no date, so it isn't among the items.
    const { rows, bars, height } = layGroups([part('A', 0, 3), part('B', 3, 1), part('C', 4, 1)], [item('a', 0, 5, 9), item('b', 1, 1, 6), item('c', 3, 1)], (one, other) => one.span.first - other.span.first);
    expect(rows.map(({ key, top, height: high, count }) => [key, top, high, count])).toEqual([['A', 0, 68, 2], ['B', 68, 40, 1], ['C', 108, 40, 0]]);
    expect([bars.map(({ item: { id }, top }) => [id, top]), height]).toEqual([[['b', 6], ['a', 34], ['c', 74]], 148]);
  });
  it('only as many as can be seen count for the height', () => {
    const items = [item('a', 0, 1, 9), item('b', 1, 2, 3), item('c', 2, 8)];
    // Lanes 0, 1 and 1. On days 4 to 6 there is only the first one.
    const { rows } = layGroups([{ key: 'A', label: 'A', hue: undefined, start: 0, count: 3 }], items, (one, other) => one.span.first - other.span.first, [4, 6]);
    expect(rows.map(({ count, height }) => [count, height])).toEqual([[1, 40]]);
  });
});
describe('the groups of a timeline', () => {
  it('are named by all levels', () => {
    const fields = [{ id: 'fldS', name: 'Status', type: 'singleSelect', options: { options: [] } }, { id: 'fldO', name: 'Approved', type: 'checkbox', options: {} }];
    const table = { id: 'tblA', fields } as unknown as TableDescription;
    const group = (level: number, value: unknown, start: number, count: number) => ({ level, value, start, count, summaries: [] }) as unknown as ListGroup;
    const busy = { id: 'selB', name: 'Busy', color: 'red' };
    const parts = partsOf([group(0, null, 0, 2), group(1, true, 0, 2), group(0, busy, 2, 3), group(1, null, 2, 1), group(1, true, 3, 2)], [{ fieldId: 'fldS', direction: 'asc' }, { fieldId: 'fldO', direction: 'asc' }], table, { timeZone: 'UTC', tables: [] } as unknown as BaseDescription);
    expect(parts.map(({ label, start, count }) => [label, start, count])).toEqual([['No Status, Approved: yes', 0, 2], ['Busy, Approved: no', 2, 1], ['Busy, Approved: yes', 3, 2]]);
    expect(partsOf([group(0, busy, 0, 5)], [{ fieldId: 'fldS', direction: 'asc' }], table, { timeZone: 'UTC', tables: [] } as unknown as BaseDescription)).toEqual([{ key: '0', label: 'Busy', hue: 'red', start: 0, count: 5 }]);
  });
});
