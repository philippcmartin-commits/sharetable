import { describe, expect, it } from 'vitest';
import { dayOf, isoOf } from '../../src/boards/dates/days.ts';
import { dayOfKey, periodName, periods } from '../../src/interfaces/dashboard/drawing/data/dates.ts';
import { groupsOf } from '../../src/interfaces/dashboard/drawing/data/groups.ts';
import { BERLIN, answer, group, item, measure, rest, table } from './invented.ts';

const dated = (interval: string, more: object = {}) => item('bar', { groupBy: 'day', interval, ...more });
describe('periods', () => {
  const all = (interval: 'day' | 'week' | 'month' | 'quarter', ...days: string[]) => periods(days.map(dayOf), interval)?.map(isoOf);
  it('have no holes', () => {
    expect(all('day', '2026-02-27', '2026-03-02')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02']);
    expect(all('week', '2026-12-21', '2027-01-04')).toEqual(['2026-12-21', '2026-12-28', '2027-01-04']);
    expect(all('month', '2026-04-01', '2026-01-01')).toEqual(['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']);
    expect(all('quarter', '2025-10-01', '2026-04-01')).toEqual(['2025-10-01', '2026-01-01', '2026-04-01']);
  });
  it('are not made up if one record has a wrong year, or if they begin on other days', () => {
    expect(all('day', '0206-03-01', '2026-03-01')).toBeUndefined();
    expect(all('week', '2026-12-21', '2026-12-29')).toBeUndefined();
    // 800 days from 1 January 2024: 366 and 365 are 731, the last 69 end on 10 March 2026.
    expect([all('day', '2024-01-01', '2026-03-10')?.length, all('day', '2024-01-01', '2026-03-11')]).toEqual([800, undefined]);
  });
  it('begin in the time zone of the base', () => {
    expect([dayOfKey('2026-02-28T23:00:00.000Z', BERLIN), dayOfKey('2026-02-28T23:00:00.000Z', 'UTC'), dayOfKey('2026-03-01', 'America/New_York')].map((day) => isoOf(day ?? 0))).toEqual(['2026-03-01', '2026-02-28', '2026-03-01']);
    expect([dayOfKey('later', BERLIN), dayOfKey(null, BERLIN), dayOfKey('2026-99-99', BERLIN)]).toEqual([null, null, null]);
  });
  it('have names', () => { expect([periodName(dayOf('2026-07-01'), 'quarter'), periodName(dayOf('2026-01-01'), 'year')]).toEqual(['Q3 2026', '2026']); });
});
describe('dates without records', () => {
  const given = answer([group('2026-03-01'), group('2026-01-01')], [[5, 3]]);
  const values = (of: Parameters<typeof groupsOf>[0], how: ReturnType<typeof measure>, fills = true) => groupsOf(of, given, how, table, BERLIN, fills).rows.map((row) => [...row.values, row.isMade]);
  it('are zero when counting and a gap in an average', () => {
    expect(values(dated('month'), measure('count'))).toEqual([[3, false], [0, true], [5, false]]);
    expect(values(dated('month'), measure('average', 'amount'))).toEqual([[3, false], [null, true], [5, false]]);
  });
  it('are nowhere if the order is by size, except in a line', () => {
    expect(values(dated('month', { order: 'largest' }), measure('count'))).toEqual([[5, false], [3, false]]);
    expect(values({ ...dated('month', { order: 'largest' }), shape: 'line' }, measure('count'))).toHaveLength(3);
  });
  it('are not claimed to be zero if they may be in the rest', () => {
    const groups = groupsOf(dated('month'), answer([group('2026-01-01'), group('2026-03-01'), rest], [[3, 5, 4]]), measure('count'), table, BERLIN, true);
    expect([groups.rows.map(({ values: [value] }) => value), groups.aside.map(({ name }) => name), groups.hasHoles]).toEqual([[3, 5], ['Other'], true]);
  });
  it('leave what has no date beside the axis', () => {
    const groups = groupsOf(dated('month'), answer([group(null), group('2026-01-01')], [[9, 3]]), measure('count'), table, BERLIN, true);
    expect([groups.rows.length, groups.aside.map(({ name, values: [value] }) => [name, value])]).toEqual([1, [['Empty', 9]]]);
  });
});
describe('names', () => {
  const namesOf = (by: string, ...groups: Parameters<typeof answer>[0]) => groupsOf(item('bar', { groupBy: by }), answer(groups, [groups.map(() => 1)]), measure('count'), table, BERLIN, true).rows.map(({ name }) => name);
  it('are never empty', () => { expect(namesOf('stage', group('a', 'New'), group('b', ' '), group(null), group(true, ''))).toEqual(['New', 'Without a name', 'Empty', 'Checked']); });
  it('of numbers look like their field', () => { expect(namesOf('margin', group(0.25, '0.25'))).toEqual(['25.0%']); });
  it('of the rest are different from all others', () => { expect([namesOf('stage', group('a', 'New'), rest)[1], namesOf('stage', group('a', 'other'), rest)[1]]).toEqual(['Other', 'Everything else']); });
  it('like __proto__ are names like any other', () => { expect(namesOf('stage', group('__proto__'), group('constructor'))).toEqual(['__proto__', 'constructor']); });
});
