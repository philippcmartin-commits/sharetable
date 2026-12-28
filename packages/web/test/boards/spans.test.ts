import { describe, expect, it } from 'vitest';
import type { FieldDescription } from '@sharetable/shared';
import { dayOf, firstWeekday, isoOf, weekStart } from '../../src/boards/dates/days.ts';
import { datedBy, moved, resized, shifted, spanOf, valueOn } from '../../src/boards/dates/spans.ts';
import type { Dated, Span } from '../../src/boards/dates/spans.ts';

const base = { timeZone: 'Europe/Berlin', tables: [] };
const field = (id: string, type: string, options: object = {}) => ({ id, type, options, access: 'editable' }) as unknown as FieldDescription;
const dated = (start: FieldDescription, end: FieldDescription | null): Dated => datedBy({ startFieldId: start.id, endFieldId: end?.id ?? null }, end ? [start, end] : [start], base) as Dated;
const time = (id: string, timeZone: string | null = null) => field(id, 'dateTime', { format: 'iso', hour12: false, timeZone });
const days = dated(field('fldA', 'date', { format: 'iso' }), field('fldB', 'date', { format: 'iso' }));
const times = dated(time('fldA'), time('fldB'));
const span = (what: Dated, start: string | null, end: string | null = null) => spanOf({ fldA: start, fldB: end }, what);
const shown = (one: Span | null) => one && [isoOf(one.first), isoOf(one.last), one.state];

describe('days as numbers', () => {
  it('count from 1970, leap days included', () => {
    // 56 years of 365 days and 14 leap days from 1972 to 2024.
    expect([dayOf('1970-01-02'), dayOf('2026-01-01'), dayOf('1969-12-31'), isoOf(20454)]).toEqual([1, 56 * 365 + 14, -1, '2026-01-01']);
  });
  it('know where a week begins: 25 December 2026 is a Friday', () => {
    const start = (first: number) => isoOf(weekStart(dayOf('2026-12-25'), first));
    expect([start(1), start(7), start(6), start(5)]).toEqual(['2026-12-21', '2026-12-20', '2026-12-19', '2026-12-25']);
    expect([firstWeekday('de-DE'), firstWeekday('en-US'), firstWeekday('en-GB'), firstWeekday('ar-EG')]).toEqual([1, 7, 1, 6]);
  });
});
describe('the days that a record covers', () => {
  it('from start to end, and one day without an end', () => {
    expect(shown(span(days, '2026-04-03', '2026-04-05'))).toEqual(['2026-04-03', '2026-04-05', 'whole']);
    expect(shown(span(days, '2026-04-03'))).toEqual(['2026-04-03', '2026-04-03', 'open']);
    expect([span(days, null, '2026-04-05'), span(days, 'soon')]).toEqual([null, null]);
  });
  it('an end before the start counts as one day, and is told apart', () => {
    expect(shown(span(days, '2026-04-05', '2026-04-03'))).toEqual(['2026-04-05', '2026-04-05', 'reversed']);
    expect(shown(span(times, '2026-04-05T10:00:00.000Z', '2026-04-05T09:00:00.000Z'))).toEqual(['2026-04-05', '2026-04-05', 'reversed']);
  });
  it('the time zone of the field decides about the day near midnight', () => {
    // 22:30 in UTC is half past midnight in Berlin, half past six in the evening in New York and half past ten in the morning in Auckland.
    const at = (zone: string) => shown(spanOf({ fldA: '2026-06-30T22:30:00.000Z' }, dated(time('fldA', zone), null)))?.[0];
    expect([at('Europe/Berlin'), at('America/New_York'), at('Pacific/Auckland'), at('UTC')]).toEqual(['2026-07-01', '2026-06-30', '2026-07-01', '2026-06-30']);
  });
  it('an end at midnight belongs to the day before', () => {
    // 22:00 UTC is midnight in Berlin in summer.
    expect(shown(span(times, '2026-06-29T18:00:00.000Z', '2026-06-30T22:00:00.000Z'))).toEqual(['2026-06-29', '2026-06-30', 'whole']);
    expect(shown(span(times, '2026-06-29T18:00:00.000Z', '2026-06-30T22:01:00.000Z'))).toEqual(['2026-06-29', '2026-07-01', 'whole']);
    expect(shown(span(times, '2026-06-30T22:00:00.000Z', '2026-06-30T22:00:00.000Z'))).toEqual(['2026-07-01', '2026-07-01', 'whole']);
  });
});
describe('moving a record', () => {
  it('keeps the time of day when clocks change', () => {
    // Berlin goes from UTC+1 to UTC+2 on 29 March 2026, and back on 25 October.
    expect(shifted('2026-03-28T08:00:00.000Z', 1, 'Europe/Berlin')).toBe('2026-03-29T07:00:00.000Z');
    expect(shifted('2026-10-24T06:00:00.000Z', 1, 'Europe/Berlin')).toBe('2026-10-25T07:00:00.000Z');
    expect(shifted('2026-03-30T07:00:00.000Z', -7, 'Europe/Berlin')).toBe('2026-03-23T08:00:00.000Z');
    // 02:30 doesn't exist on that day, so it becomes 03:30.
    expect(shifted('2026-03-28T01:30:00.000Z', 1, 'Europe/Berlin')).toBe('2026-03-29T01:30:00.000Z');
  });
  it('moves both ends, over the end of February too', () => {
    expect(moved(span(days, '2026-02-27', '2026-02-28') as Span, 2, days)).toEqual({ start: '2026-03-01', end: '2026-03-02' });
    expect(moved(span(days, '2026-02-27') as Span, -27, days)).toEqual({ start: '2026-01-31' });
    // From one side of the clock change to the other: 20:00 to 10:00 in Berlin before and after.
    expect(moved(span(times, '2026-03-27T19:00:00.000Z', '2026-03-28T09:00:00.000Z') as Span, 1, times)).toEqual({ start: '2026-03-28T19:00:00.000Z', end: '2026-03-29T08:00:00.000Z' });
  });
  it('moves an end that is before its start along, so nothing is lost', () => { expect(moved(span(days, '2026-04-05', '2026-04-03') as Span, 1, days)).toEqual({ start: '2026-04-06', end: '2026-04-04' }); });
  it('changes one end, at most up to the other', () => {
    const one = span(days, '2026-04-03', '2026-04-05') as Span;
    expect([resized(one, 'end', 2, days), resized(one, 'start', -1, days), resized(one, 'end', -9, days), resized(one, 'start', 9, days)])
      .toEqual([{ end: '2026-04-07' }, { start: '2026-04-02' }, { end: '2026-04-03' }, { start: '2026-04-05' }]);
    expect(resized(span(days, '2026-04-03', '2026-04-03') as Span, 'end', -1, days)).toBe(null);
    // From 14:00 to 10:00 two days later: on the day of the start 10:00 would be too early.
    expect(resized(span(times, '2026-06-01T12:00:00.000Z', '2026-06-03T08:00:00.000Z') as Span, 'end', -2, times)).toEqual({ end: '2026-06-02T08:00:00.000Z' });
  });
  it('gives an end to a record without a usable one', () => {
    expect(resized(span(days, '2026-04-03') as Span, 'end', 2, days)).toEqual({ end: '2026-04-05' });
    expect(resized(span(days, '2026-04-05', '2026-04-01') as Span, 'end', 1, days)).toEqual({ end: '2026-04-06' });
    expect(resized(span(times, '2026-03-28T08:00:00.000Z') as Span, 'end', 1, times)).toEqual({ end: '2026-03-29T07:00:00.000Z' });
    const mixed = dated(field('fldA', 'date', { format: 'iso' }), time('fldB'));
    expect(resized(span(mixed, '2026-06-01') as Span, 'end', 1, mixed)).toEqual({ end: '2026-06-02T07:00:00.000Z' });
    expect([resized(span(days, '2026-04-03') as Span, 'start', -1, days), resized(span(days, '2026-04-03') as Span, 'end', -1, days)]).toEqual([null, null]);
  });
  it('a new record begins at nine, or on the day alone', () => {
    expect([valueOn(dayOf('2026-01-15'), times.start), valueOn(dayOf('2026-07-15'), times.start), valueOn(dayOf('2026-07-15'), days.start)]).toEqual(['2026-01-15T08:00:00.000Z', '2026-07-15T07:00:00.000Z', '2026-07-15']);
  });
});
