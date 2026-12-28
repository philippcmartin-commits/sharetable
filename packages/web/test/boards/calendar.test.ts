import { describe, expect, it } from 'vitest';
import { dayAfter, pageOf, turned } from '../../src/boards/calendar/pages.ts';
import { layWeek } from '../../src/boards/calendar/weeks.ts';
import type { Week } from '../../src/boards/calendar/weeks.ts';
import { dateKey } from '../../src/boards/dates/dateKeys.ts';
import { dayOf, isoOf } from '../../src/boards/dates/days.ts';

const item = (id: string, first: number, last = first) => ({ id, span: { first, last } });
const lanes = ({ bars }: Week<{ id: string; span: { first: number; last: number } }>) => bars.map(({ item: { id }, lane, from, to }) => `${id} ${lane}: ${from}-${to}`);

describe('the bars of a week', () => {
  it('stand below each other where they overlap, and in one row where they don\'t', () => {
    // The week is from day 100 to 106.
    const week = layWeek([item('a', 98, 101), item('b', 100, 102), item('c', 102, 103), item('d', 104), item('e', 106, 120), item('f', 107)], 100);
    expect(lanes(week)).toEqual(['a 0: 0-1', 'b 1: 0-2', 'c 0: 2-3', 'd 0: 4-4', 'e 0: 6-6']);
    expect(week.bars.map(({ isFromBefore, isGoingOn }) => [isFromBefore, isGoingOn])).toEqual([[true, false], [false, false], [false, false], [false, false], [false, true]]);
    expect([week.lanes, week.counts, week.hidden]).toEqual([2, [2, 2, 2, 1, 1, 0, 1], [0, 0, 0, 0, 0, 0, 0]]);
  });
  it('that don\'t fit are counted for each day, and the last row is kept for that', () => {
    const all = [item('a', 100, 101), item('b', 100), item('c', 100), item('d', 101)];
    // a in row 0, b in 1, c in 2, d in 1: three rows. Of two, one is left for bars.
    expect(layWeek(all, 100, 2)).toMatchObject({ lanes: 3, hidden: [2, 1, 0, 0, 0, 0, 0], counts: [3, 2, 0, 0, 0, 0, 0] });
    expect(lanes(layWeek(all, 100, 2))).toEqual(['a 0: 0-1']);
    expect(lanes(layWeek(all, 100, 3))).toEqual(['a 0: 0-1', 'b 1: 0-0', 'c 2: 0-0', 'd 1: 1-1']);
  });
  it('the one that is being moved is always seen', () => { expect(lanes(layWeek([item('a', 100, 101), item('b', 100), item('c', 100)], 100, 2, 'c'))).toEqual(['c 0: 0-0']); });
  it('reach over the whole week', () => { expect(lanes(layWeek([item('a', 0, 999), item('b', 103)], 100))).toEqual(['a 0: 0-6', 'b 1: 3-3']); });
});
describe('the pages of a calendar', () => {
  const page = (day: string, scale: 'month' | 'week', first: number) => { const { first: from, last } = pageOf(dayOf(day), scale, first); return [isoOf(from), isoOf(last)]; };
  it('are the weeks that a month touches', () => {
    // 1 April 2026 is a Wednesday, the 30th a Thursday. 1 February 2026 is a Sunday, the 28th a Saturday.
    expect(page('2026-04-15', 'month', 1)).toEqual(['2026-03-30', '2026-05-03']);
    expect(page('2026-02-10', 'month', 7)).toEqual(['2026-02-01', '2026-02-28']);
    expect(page('2026-02-10', 'month', 1)).toEqual(['2026-01-26', '2026-03-01']);
    expect(page('2026-12-25', 'week', 1)).toEqual(['2026-12-21', '2026-12-27']);
  });
  it('turn by a month or a week', () => {
    const next = (day: string, scale: 'month' | 'week', by: 1 | -1) => isoOf(turned(dayOf(day), scale, by));
    expect([next('2026-01-31', 'month', 1), next('2026-03-31', 'month', -1), next('2026-12-28', 'week', 1)]).toEqual(['2026-02-28', '2026-02-28', '2027-01-04']);
  });
  it('are walked with keys', () => {
    // 25 December 2026 is a Friday.
    const go = (key: string) => { const to = dayAfter(key, dayOf('2026-12-25'), 1); return to === null ? null : isoOf(to); };
    expect(['ArrowRight', 'ArrowUp', 'Home', 'End', 'PageDown', 'x'].map(go)).toEqual(['2026-12-26', '2026-12-18', '2026-12-21', '2026-12-27', '2027-01-25', null]);
  });
});
describe('keys that change dates', () => {
  const key = (name: string, more: object = {}) => dateKey({ key: name, shiftKey: true, ctrlKey: false, metaKey: false, altKey: false, ...more });
  it('Shift moves, and with Ctrl or Cmd the end alone', () => {
    expect([key('ArrowLeft'), key('ArrowDown'), key('ArrowRight', { ctrlKey: true }), key('ArrowUp', { metaKey: true })]).toEqual([{ what: 'move', days: -1 }, { what: 'move', days: 7 }, { what: 'end', days: 1 }, { what: 'end', days: -7 }]);
    expect([key('ArrowLeft', { shiftKey: false }), key('a'), key('ArrowLeft', { altKey: true })]).toEqual([null, null, null]);
  });
});
