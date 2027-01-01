import type { Id } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import { placeAt, placed, placeIn, rowsNow, seenIn, stepped } from '../../../src/interfaces/build/record/placing.ts';
import type { Beside, Box, Rows, Way } from '../../../src/interfaces/build/record/placing.ts';
import { source } from './invented.ts';

const id = (name: string) => name as unknown as Id<'field'>;
/** "ab c": a and b in one row, c below them. */
const rows = (text: string): Rows => text.split(' ').map((row) => [...row].map(id));
const words = (all: Rows): string => all.map((row) => row.join('')).join(' ');
const put = (from: string, name: string, side: Beside['side'], by: string): string => words(placed(rows(from), id(name), { by: id(by), side }));

describe('a field is put somewhere else', () => {
  it.each([
    ['a b c', 'c', 'left', 'a', 'ca b'], ['a b c', 'c', 'right', 'a', 'ac b'], ['a b c', 'c', 'above', 'a', 'c a b'], ['a b c', 'a', 'below', 'b', 'b a c'],
    ['abc d', 'a', 'right', 'c', 'bca d'], ['abc d', 'c', 'left', 'a', 'cab d'], ['ab c', 'a', 'above', 'b', 'a b c'], ['ab c', 'a', 'below', 'b', 'b a c'], ['ab c', 'b', 'below', 'c', 'a c b'],
  ] as const)('%s: %s %s %s', (from, name, side, by, expected) => { expect(put(from, name, side, by)).toBe(expected); });
  it('comes new into a row or between two', () => {
    expect(put('a b', 'n', 'below', 'a')).toBe('a n b');
    expect(put('a b', 'n', 'right', 'b')).toBe('a bn');
  });
  it('finds no room as the fifth of a row, but may move within a full one', () => {
    const full = rows('abcd e');
    expect(placed(full, id('e'), { by: id('b'), side: 'left' })).toBe(full);
    expect(put('abcd e', 'd', 'left', 'a')).toBe('dabc e');
  });
  it('gives back the same rows where nothing changes, so that nothing is saved', () => {
    const now = rows('ab c');
    for (const [name, side, by] of [['a', 'left', 'b'], ['b', 'right', 'a'], ['a', 'left', 'a'], ['c', 'below', 'a'], ['c', 'above', 'c'], ['c', 'below', 'gone']] as const) expect(placed(now, id(name), { by: id(by), side }), `${name} ${side} ${by}`).toBe(now);
  });
});
describe('with the keyboard', () => {
  const walk = (from: string, name: string, ...ways: Way[]): string[] => { let now = rows(from); return ways.map((way) => { now = stepped(now, id(name), way); return words(now); }); };
  it('goes right through every place, and left all the way back', () => {
    expect(walk('a bc d', 'a', 'right', 'right', 'right', 'right', 'right', 'right', 'right')).toEqual(['abc d', 'bac d', 'bca d', 'bc a d', 'bc ad', 'bc da', 'bc d a']);
    expect(walk('bc d a', 'a', 'left', 'left', 'left', 'left', 'left', 'left', 'left')).toEqual(['bc da', 'bc ad', 'bc a d', 'bca d', 'bac d', 'abc d', 'a bc d']);
  });
  it('goes up and down in rows of its own', () => {
    expect(walk('ab cd e', 'b', 'down', 'down', 'down', 'up')).toEqual(['a b cd e', 'a cd b e', 'a cd e b', 'a cd b e']);
    expect(walk('ab c', 'b', 'up')).toEqual(['b a c']);
  });
  it('passes over a full row, and stops at the ends', () => {
    expect(walk('a bcde f', 'a', 'right', 'right')).toEqual(['bcde a f', 'bcde af']);
    const only = rows('a b');
    expect(stepped(only, id('a'), 'up')).toBe(only);
    expect(stepped(only, id('b'), 'right')).toBe(only);
  });
});
it('counts places from 1', () => { expect(placeIn(rows('a bc'), id('c'))).toEqual({ row: 2, rows: 2, at: 2, beside: 2 }); });
it('begins with what is on the screen, and after that with what is saved, completed by what is new', () => {
  const now = source(['a', 'b', 'c', { fieldId: 'x', shown: false }]);
  expect(words(rowsNow(now, rows('c a b')))).toBe('c a b');
  expect(words(rowsNow({ ...now, rows: [[id('b'), id('a')]] }, rows('c a b')))).toBe('ba c');
});
describe('fields that this person can\'t see', () => {
  /** Capitals aren't seen. */
  const isSeen = (one: string): boolean => one === one.toLowerCase();
  const beside = (from: string, name: string, side: Beside['side'], by: string): string => words(placed(rows(from), id(name), { by: id(by), side }, isSeen));
  it('take no room in a row, and get one of their own when it would be too long', () => {
    expect(beside('abcD e', 'e', 'right', 'b')).toBe('abec D');
    expect(beside('aBCD e f', 'e', 'left', 'a')).toBe('ea BCD f');
    expect(beside('abD e', 'e', 'right', 'b')).toBe('abeD');
    expect(beside('abcd e', 'e', 'right', 'b')).toBe('abcd e');
  });
  it('are passed over by the keys', () => {
    const step = (from: string, name: string, way: Way): string => words(stepped(rows(from), id(name), way, isSeen));
    expect([step('a B c', 'c', 'up'), step('a B c', 'c', 'left'), step('a B c', 'a', 'down'), step('aB c', 'a', 'right')]).toEqual(['c a B', 'ac B', 'B c a', 'B ac']);
    expect(words(seenIn(rows('a B cD'), isSeen))).toBe('a c');
  });
  it('stay behind the field before them when somebody moves the first one', () => {
    const now = source(['a', 'B', 'c', 'd']);
    expect(words(rowsNow(now, rows('a c d')))).toBe('a B c d');
    expect(words(placed(rowsNow(now, rows('a c d')), id('d'), { by: id('a'), side: 'right' }, isSeen))).toBe('ad B c');
    expect(words(rowsNow(source(['B', 'C', 'a']), rows('a')))).toBe('B C a');
  });
});

describe('where something lands', () => {
  /** Rows 60 high with 20 between them, 400 wide. */
  const drawn = (all: Rows): Map<string, Box> => new Map(all.flatMap((row, at) => row.map((name, index) => [name, { left: index * (400 / row.length), right: (index + 1) * (400 / row.length) - 10, top: at * 80, bottom: at * 80 + 60 }] as const)));
  const at = (from: string, name: string, x: number, y: number): string => { const all = rows(from); const to = placeAt(all, id(name), drawn(all), { x, y }); return to ? `${to.side} ${to.by}` : 'nowhere'; };
  it('is beside a field in the middle of its row, by the half', () => {
    expect([at('a b c', 'c', 50, 30), at('a b c', 'c', 350, 30), at('ab c', 'c', 190, 30), at('ab c', 'c', 210, 30)]).toEqual(['left a', 'right a', 'right a', 'left b']);
  });
  it('is between rows at their edges, in the gap, and beyond the first and the last', () => {
    expect([at('a b c', 'c', 50, 5), at('a b c', 'c', 50, 55), at('a b c', 'c', 50, 75), at('a b c', 'a', 50, 900), at('a b c', 'c', 50, -90)]).toEqual(['above a', 'below a', 'above b', 'below c', 'above a']);
  });
  it('is never inside of a full row', () => {
    expect([at('abcd e', 'e', 150, 20), at('abcd e', 'e', 150, 40), at('abcd e', 'a', 130, 30)]).toEqual(['above a', 'below a', 'left b']);
  });
  it('is found also where the fields of a row stand below each other', () => {
    const all = rows('ab c');
    const boxes = new Map<string, Box>([['a', { left: 0, right: 300, top: 0, bottom: 50 }], ['b', { left: 0, right: 300, top: 60, bottom: 110 }], ['c', { left: 0, right: 300, top: 120, bottom: 170 }]]);
    const to = (y: number) => placeAt(all, id('c'), boxes, { x: 20, y });
    expect([to(5), to(30), to(65), to(90), to(105)]).toEqual([{ by: 'a', side: 'above' }, { by: 'a', side: 'right' }, { by: 'b', side: 'left' }, { by: 'b', side: 'right' }, { by: 'a', side: 'below' }]);
  });
  it('is found also where four stand two by two', () => {
    const all = rows('abcd');
    const boxes = new Map<string, Box>([...'abcd'].map((name, at) => [name, { left: (at % 2) * 200, right: (at % 2) * 200 + 190, top: at < 2 ? 0 : 80, bottom: at < 2 ? 60 : 140 }]));
    const to = (x: number, y: number) => placeAt(all, id('a'), boxes, { x, y });
    expect([to(220, 40), to(380, 40), to(20, 85), to(150, 85)]).toEqual([{ by: 'b', side: 'left' }, { by: 'b', side: 'right' }, { by: 'c', side: 'left' }, { by: 'c', side: 'right' }]);
  });
  it('is nowhere without a field', () => { expect(placeAt([], id('a'), new Map(), { x: 1, y: 1 })).toBeNull(); });
});
