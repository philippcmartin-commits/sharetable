import { describe, expect, it } from 'vitest';
import { moved } from '../../../src/interfaces/build/dashboard/arrange.ts';
import { boxesOf, columnsAt, onPage, orderWhile, placeAt, remsOf, spotsFor } from '../../../src/interfaces/build/dashboard/lines.ts';
import type { Size } from '../../../src/interfaces/build/dashboard/lines.ts';

/** Twelve columns of 90 with gaps of 10: three of them end at 290, six at 590. */
const grid = { width: 1190, gap: 10 };
const size = (columns: number, height = 100): Size => ({ columns, height });
const corners = (sizes: readonly Size[]): string => boxesOf(sizes, grid).map(({ left, top }) => `${left},${top}`).join(' ');
/** The lower edge of the others. */
const endOf = (others: readonly Size[]): number => Math.max(0, ...boxesOf(others, grid).map(({ bottom }) => bottom));
const drop = (others: readonly Size[], one: Size, x: number, y: number, own: number | null = null): number => placeAt(spotsFor(others, one, grid), { x, y }, own, endOf(others));

describe('lines of twelve columns', () => {
  it('are filled from the left, and what has no room begins the next one below the highest', () => {
    expect(corners([size(3), size(3, 250), size(6), size(6), size(12), size(2)])).toBe('0,0 300,0 600,0 0,260 0,370 0,480');
    expect(boxesOf([size(3), size(12, 50)], grid)).toEqual([{ left: 0, top: 0, right: 290, bottom: 100 }, { left: 0, top: 110, right: 1190, bottom: 160 }]);
  });
  it('leave room empty that the next one is too wide for', () => { expect(corners([size(9), size(6), size(6)])).toBe('0,0 0,110 600,110'); });
  it('have half of the columns on a tablet, and all of them for everything on a phone', () => {
    expect([[3, 80], [3, 62], [7, 62], [3, 41], [3, 40], [12, 24]].map(([width = 0, rems = 0]) => columnsAt(width, rems))).toEqual([3, 6, 12, 6, 12, 12]);
  });
});
describe('the spot of something new', () => {
  it('is as large as it will be, also where nobody could read less', () => {
    expect([['number', 'low'], ['chart', 'low'], ['chart', 'medium'], ['list', 'high']].map(([kind, height]) => remsOf({ kind, height } as never))).toEqual([10.5, 16.5, 20, 32]);
    expect(spotsFor([], size(6, 320), grid)).toEqual([{ left: 0, top: 0, right: 590, bottom: 320 }]);
  });
  it('is one for each place between the others', () => {
    expect(spotsFor([size(6), size(6), size(12)], size(6), grid).map(({ left, top }) => `${left},${top}`)).toEqual(['0,0', '600,0', '0,110', '0,220']);
  });
});
describe('where it is let go', () => {
  it('on an empty page is the only place, wherever the pointer is', () => { expect([[5, 5], [1100, 900], [-20, -20]].map(([x = 0, y = 0]) => drop([], size(6), x, y))).toEqual([0, 0, 0]); });
  it('between two items, before the first, and behind the last', () => {
    const three = [size(3), size(3), size(3)];
    expect([10, 250, 310, 550, 650, 1100].map((x) => drop(three, size(3), x, 50))).toEqual([0, 0, 1, 1, 2, 3]);
  });
  it('at the right edge of a line with room is beside the others, and the next line stays', () => {
    expect(drop([size(6), size(12)], size(3), 1180, 50)).toBe(1);
    expect(corners([size(6), size(3), size(12)])).toBe('0,0 600,0 0,110');
  });
  it('in one of several lines stays in this line, also beside the spot', () => {
    const lines = [size(6), size(6), size(12), size(6), size(6)];
    expect([[100, 50], [700, 50], [100, 160], [1100, 160], [100, 300], [700, 300]].map(([x = 0, y = 0]) => drop(lines, size(6), x, y))).toEqual([0, 1, 2, 2, 3, 4]);
  });
  it('below everything is behind all of them, also if there is room further up', () => {
    expect(drop([size(6), size(6)], size(6), 100, 900)).toBe(2);
    expect(drop([size(6)], size(6), 100, 900)).toBe(1);
  });
  it('in the middle of a spot is this place, whatever stands around it', () => {
    const others = [size(6, 80), size(3, 300), size(12, 200), size(4), size(4, 260), size(9)];
    spotsFor(others, size(3), grid).forEach(({ left, top, right, bottom }, place) => { expect(drop(others, size(3), (left + right) / 2, (top + bottom) / 2)).toBe(place); });
  });
  it('leaves an item where it is as long as the pointer is on it', () => {
    // Between two low ones a high one, pressed at its title. Its middle would be nearer at the first place.
    const low = [size(12, 100), size(12, 100)];
    expect([drop(low, size(12, 500), 600, 120, 1), drop(low, size(12, 500), 600, 120)]).toEqual([1, 0]);
    expect(drop(low, size(12, 500), 600, 90, 1)).toBe(0);
  });
});
describe('a page that is drawn smaller', () => {
  it('has the same places below the same things', () => {
    const others = [size(3), size(3), size(3)];
    const around = { left: 250, top: 160, width: 1190 * 0.7 };
    const point = onPage({ x: 250 + 310 * 0.7, y: 160 + 50 * 0.7 }, around, 1190);
    expect([Math.round(point.x), Math.round(point.y)]).toEqual([310, 50]);
    expect(drop(others, size(3), point.x, point.y)).toBe(1);
  });
  it('and one that is scrolled', () => { expect(onPage({ x: 300, y: 100 }, { left: 200, top: -400, width: 600 }, 600)).toEqual({ x: 100, y: 500 }); });
});
describe('the order while something is dragged', () => {
  const all = ['a', 'b', 'c', 'd'];
  const seen = (from: number | null, place: number): string => [...all.map((name, index) => [orderWhile(index, from, place), name] as const), ...from === null ? [[place, '+'] as const] : []]
    .toSorted(([one], [other]) => one - other).map(([, name]) => name).join('');
  it('is the one that there will be', () => {
    for (let from = 0; from < all.length; from += 1) for (let place = 0; place < all.length; place += 1) expect(seen(from, place)).toBe(moved(all, from, place).join(''));
    expect([0, 2, 4].map((place) => seen(null, place))).toEqual(['+abcd', 'ab+cd', 'abcd+']);
  });
});
