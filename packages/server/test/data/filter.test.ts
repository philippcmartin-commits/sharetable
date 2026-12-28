import { describe, expect, it } from 'vitest';
import type { Condition, Field, FilterGroup, Operand, Operator, StoredCell } from '@sharetable/shared';
import { compileFilter } from '../../src/data/filter/compile.ts';
import { clientLink, clients, context, field, file, options, people, record, select, tags } from './sample.ts';

const zone = 'America/Mexico_City';
const text = field('text');
const number = field('number', { precision: 0, allowNegative: true });
const box = field('checkbox');
const day = field('date', { format: 'iso' });
const time = field('dateTime', { format: 'iso', hour12: false, timeZone: null });
const list = field('formula', { formula: '', result: 'list', timeZone: 'UTC' });
const numbers = field('lookup', { linkFieldId: clientLink.id, targetFieldId: number.id, filter: null });
const all = [text, number, box, day, time, list, numbers, select, tags, clientLink];
const matches = (target: Field, cell: StoredCell, operator: Operator, value?: Operand, more = {}): boolean =>
  compileFilter({ match: 'all', items: [{ fieldId: target.id, operator, ...(value === undefined ? {} : { value }) } as Condition] }, context([...all, target], more))(record({ [target.id]: cell }));
const items = (...values: number[]) => values.map((value) => ({ recordId: clients.acme, value }));

describe('conditions', () => {
  it.each<[Field, StoredCell, Operator, Operand | undefined, boolean]>([
    [text, 'Hello', 'contains', 'ell', true], [text, 'Hello', 'contains', 'HELLO', true], [text, null, 'contains', 'a', false], [text, null, 'doesNotContain', 'a', true],
    [text, 'a', 'is', 'a', true], [text, 'a', 'isNot', 'a', false], [text, null, 'isNot', 'a', true], [text, null, 'isEmpty', undefined, true], [text, 'x', 'isNotEmpty', undefined, true],
    [number, 5, 'gt', 4, true], [number, 5, 'gte', 5, true], [number, 5, 'lt', 5, false], [number, null, 'lt', 5, false], [number, 0, 'is', 0, true], [number, 0, 'isEmpty', undefined, false], [number, null, 'isNot', 5, true],
    [box, null, 'is', false, true], [box, true, 'is', true, true], [box, true, 'is', false, false],
    [select, options.open, 'isAnyOf', [options.open, options.done], true], [select, null, 'isNoneOf', [options.open], true], [select, options.open, 'is', options.open, true],
    [tags, [options.open, options.done], 'hasAllOf', [options.open, options.done], true], [tags, [options.open], 'hasAllOf', [options.open, options.done], false],
    [tags, [options.open, options.done], 'isExactly', [options.done, options.open], true], [tags, [options.open, options.done], 'isExactly', [options.done], false], [tags, null, 'hasNoneOf', [options.done], true],
    [clientLink, [clients.acme], 'hasAnyOf', [clients.acme], true], [clientLink, [clients.acme], 'contains', 'acm', true], [list, ['a', 'b'], 'hasAnyOf', ['b'], true],
    [numbers, items(1, 9), 'gt', 5, true], [numbers, items(1, 9), 'gt', 10, false], [numbers, items(1, 9), 'isNot', 9, false], [numbers, null, 'isEmpty', undefined, true],
    [field('attachment'), [file], 'fileNameContains', 'plan', true], [field('attachment'), [file], 'fileTypeIs', 'application', true], [field('attachment'), [file], 'fileTypeIs', 'image', false],
    [field('autonumber'), null, 'is', 1, true], [field('createdBy'), null, 'is', people.ada, true],
  ])('%o with %o %s %o is %s', (target, cell, operator, value, result) => expect(matches(target, cell, operator, value)).toBe(result));

  it('know the current user and their groups', () => {
    const owner = field('singleUser');
    expect(matches(owner, people.ada, 'is', { actor: 'currentUser' })).toBe(true);
    expect(matches(owner, people.ben, 'is', { actor: 'currentUser' })).toBe(false);
    expect(matches(owner, people.ben, 'isAnyOf', { actor: 'usersInMyGroups' })).toBe(true);
    for (const operator of ['is', 'isNot'] as const) expect(matches(owner, people.ben, operator, { actor: 'currentUser' }, { userId: null }), 'nobody asks').toBe(false);
  });
  it('match nothing on a deleted field or an error, also when negative', () => {
    const gone = (operator: Operator): boolean => compileFilter({ match: 'all', items: [{ fieldId: field('text').id, operator, value: 'x' }] }, context([]))(record({}));
    expect(gone('isNot')).toBe(false);
    expect(gone('isEmpty')).toBe(false);
    const broken = { error: 'ERROR', message: 'x' } as const;
    expect(matches(list, broken, 'hasNoneOf', ['x'])).toBe(false);
    expect(matches(list, broken, 'isNotEmpty')).toBe(true);
  });
  it('combine in nested groups', () => {
    const filter: FilterGroup = { match: 'any', items: [{ fieldId: text.id, operator: 'is', value: 'a' }, { match: 'all', items: [{ fieldId: number.id, operator: 'gt', value: 1 }, { fieldId: box.id, operator: 'is', value: true }] }] };
    const test = compileFilter(filter, context(all));
    expect([{ [text.id]: 'a' }, { [number.id]: 2, [box.id]: true as const }, { [number.id]: 2 }].map((cells) => test(record(cells)))).toEqual([true, true, false]);
  });
  it('look through the eyes of the person when told to', () => {
    expect(matches(clientLink, [clients.acme], 'isNotEmpty', undefined, { see: () => null })).toBe(false);
  });
});

describe('dates', () => {
  // 05:30 UTC on the 25th is still the 24th in Mexico City.
  const early = { nowMs: Date.parse('2026-12-25T05:30:00Z') };
  it('use the zone of the condition for "today"', () => {
    expect(matches(day, '2026-12-24', 'lt', { mode: 'today', timeZone: zone }, early)).toBe(false);
    expect(matches(day, '2026-12-24', 'lt', { mode: 'today', timeZone: 'UTC' }, early)).toBe(true);
    expect(matches(day, '2026-12-24', 'lt', { mode: 'today', timeZone: zone }, { nowMs: Date.parse('2026-12-25T06:00:00Z') })).toBe(true);
  });
  it('place a time in the day of the zone', () => {
    const at = '2026-12-25T05:30:00.000Z';
    expect(matches(time, at, 'is', { mode: 'exactDate', date: '2026-12-24', timeZone: zone })).toBe(true);
    expect(matches(time, at, 'gt', { mode: 'exactDate', date: '2026-12-24', timeZone: zone })).toBe(false);
    expect(matches(time, at, 'gte', { mode: 'exactDate', date: '2026-12-25', timeZone: 'UTC' })).toBe(true);
    expect(matches(time, null, 'lt', { mode: 'today', timeZone: zone })).toBe(false);
  });
  it('have a short and a long day when clocks change', () => {
    const berlin = (iso: string, date: string) => matches(time, iso, 'is', { mode: 'exactDate', date, timeZone: 'Europe/Berlin' });
    expect(berlin('2026-03-29T21:59:00.000Z', '2026-03-29')).toBe(true);
    expect(berlin('2026-03-29T22:00:00.000Z', '2026-03-29')).toBe(false);
    expect(berlin('2026-10-25T22:59:00.000Z', '2026-10-25')).toBe(true);
  });
  it.each<[string, Operand, boolean]>([
    ['2026-12-20', { mode: 'thisWeek', timeZone: zone }, true], ['2026-12-26', { mode: 'thisWeek', timeZone: zone }, true], ['2026-12-27', { mode: 'thisWeek', timeZone: zone }, false],
    ['2026-12-01', { mode: 'thisMonth', timeZone: zone }, true], ['2026-11-30', { mode: 'thisMonth', timeZone: zone }, false], ['2026-12-31', { mode: 'thisYear', timeZone: zone }, true],
    ['2026-12-18', { mode: 'pastWeek', timeZone: zone }, true], ['2026-12-17', { mode: 'pastWeek', timeZone: zone }, false], ['2026-12-28', { mode: 'nextDays', days: 3, timeZone: zone }, true],
  ])('%s is within %o: %s', (value, range, result) => expect(matches(day, value, 'isWithin', range)).toBe(result));
});
