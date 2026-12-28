import { describe, expect, it } from 'vitest';
import { slotsFor } from '../../src/interfaces/dashboard/drawing/data/paints.ts';
import { rowHints } from '../../src/interfaces/dashboard/drawing/space.ts';
import { answer, draw, group, item, measure, rest } from './invented.ts';

const letters = (count: number) => Array.from({ length: count }, (_, index) => group(String.fromCharCode(97 + index)));
const average = { measure: { how: 'average', fieldId: 'amount' } };
const three = letters(3);
describe('the shape', () => {
  const shapeOf = (...of: Parameters<typeof draw>) => { const { shape, notes } = draw(...of).chart; return [shape, notes.length]; };
  it('is the chosen one if that is true', () => {
    expect(shapeOf(item('pie'), answer(three, [[1, 2, 3]]))).toEqual(['round', 0]);
    expect(shapeOf(item('stackedBar', { splitBy: 'tags' }), answer(three, [[1, 2, 3], [1, 1, 1]], letters(2)))).toEqual(['stackedBar', 0]);
  });
  it('is no circle for averages and for values below zero, and says why', () => {
    expect(shapeOf(item('pie', average), answer(three, [[1, 2, 3]]))).toEqual(['bar', 1]);
    expect(shapeOf(item('donut'), answer(three, [[1, -2, 3]]))).toEqual(['bar', 1]);
  });
  it('doesn\'t stack averages, nor areas below zero', () => {
    expect(shapeOf(item('stackedBar', { ...average, splitBy: 'tags' }), answer(three, [[1, 2, 3], [1, 1, 1]], letters(2)))).toEqual(['bar', 1]);
    expect(shapeOf(item('area', { ...average, splitBy: 'tags' }), answer(three, [[1, 2, 3], [1, 1, 1]], letters(2)))).toEqual(['line', 1]);
    expect(shapeOf(item('area', { splitBy: 'tags' }), answer(three, [[1, 2, 3], [1, -1, 1]], letters(2)))).toEqual(['line', 1]);
    expect(shapeOf(item('area', average), answer(three, [[1, -2, 3]]))).toEqual(['area', 0]);
  });
});
describe('more than eight', () => {
  it('slices: the largest stay in their order, the others are added up', () => {
    // The smallest three are 1, 2 and 3; the server had put 10 more together.
    const { chart } = draw(item('pie'), answer([...letters(11), rest], [[5, 1, 9, 8, 2, 7, 6, 3, 4, 10, 11, 10]]));
    expect(chart.rows.map(({ name, values: [value] }) => `${name} ${value}`)).toEqual(['a 5', 'c 9', 'd 8', 'f 7', 'g 6', 'i 4', 'j 10', 'k 11', 'Other 16']);
    expect(chart.rowPaints?.at(-1)).toBe('other');
  });
  it('series: the same, for every row', () => {
    const values = Array.from({ length: 10 }, (_, line) => [line + 1, 1]);
    const { series } = draw(item('stackedBar', { splitBy: 'tags' }), answer(letters(2), values, letters(10))).chart;
    expect(series.map(({ name }) => name)).toEqual(['c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'Other']);
    expect(series.at(-1)?.values).toEqual([3, 2]);
  });
  it('averages are never put together: the rest is left out, and said', () => {
    const { series, notes } = draw(item('line', { ...average, splitBy: 'tags' }), answer(letters(1), Array.from({ length: 10 }, (_, line) => [line]), letters(10))).chart;
    expect([series.length, notes]).toEqual([8, ['Only the 8 with the largest values are drawn. The table has 2 more.']]);
  });
  it('bars of one colour are all there', () => { expect(draw(item('bar'), answer(letters(20), [letters(20).map(() => 1)])).chart.rows).toHaveLength(20); });
  it('the table always has all of them', () => { expect(draw(item('pie'), answer(letters(20), [letters(20).map(() => 1)])).groups.rows).toHaveLength(20); });
});
describe('colours', () => {
  it('are those of the options, and what is empty has a grey of its own', () => {
    expect(draw(item('bar'), answer([group('a', 'A', 'red'), group(null)], [[1, 2]])).chart.rowPaints).toEqual([{ hue: 'red' }, 'empty']);
    expect(draw(item('bar'), answer(three, [[1, 2, 3]])).chart.rowPaints).toBeNull();
  });
  it('stay with their group when a filter takes others away', () => {
    const before = slotsFor([group('a'), group('b'), group('c')], new Map());
    const after = slotsFor([group('b'), group('d'), group('c')], before);
    expect(['b', 'c', 'd'].map((key) => after.get(`string ${key}`))).toEqual([2, 3, 1]);
  });
  it('are different for the text 1 and the number 1', () => { expect([...slotsFor([group('1'), group(1)], new Map()).values()]).toEqual([1, 2]); });
  it('are never the same for two groups, whatever was there before', () => {
    let slots = slotsFor(letters(8), new Map());
    slots = slotsFor([group('x'), group('b')], slots);
    const now = [group('a'), group('x'), group('b')];
    slots = slotsFor(now, slots);
    expect(new Set(now.map(({ key }) => slots.get(`string ${key}`))).size).toBe(3);
  });
});
describe('a total', () => {
  const hintOf = (splitBy: string, how = {}) => {
    const { chart } = draw(item('bar', { splitBy, ...how }), answer(letters(1), [[2], [3]], letters(2)));
    return rowHints(chart, measure('count'))(0);
  };
  it('is said only where no record counts twice', () => {
    expect(hintOf('stage')).toMatchObject({ title: 'a', lines: [{ value: '2', name: 'a' }, { value: '3', name: 'b' }], foot: '5 together' });
    expect(['tags', 'several', 'gone'].map((id) => hintOf(id).foot)).toEqual([undefined, undefined, undefined]);
    expect(hintOf('one').foot).toBe('5 together');
    expect(hintOf('stage', average).foot).toBeUndefined();
  });
});
describe('notes', () => {
  const notesOf = (more: object, ...of: Parameters<typeof answer>) => draw(item('line', { groupBy: 'day', interval: 'month', ...more }), answer(...of)).chart.notes;
  it('say what the axis can\'t show', () => {
    expect(notesOf({}, [group('2026-01-01'), group(null)], [[1, 12]])).toEqual(['Without a date: 12.']);
    expect(notesOf({}, [group('2026-01-01'), group('2026-05-01'), rest], [[1, 12, 7]])).toEqual(['The dates with the smallest values are not drawn, together 7.']);
    expect(notesOf({ interval: 'day' }, [group('0206-01-01'), group('2026-05-01')], [[1, 12]])).toEqual(['Dates without records are left out.']);
  });
  it('have no total that would count records twice', () => { expect(notesOf({ splitBy: 'tags' }, [group('2026-01-01'), group(null)], [[1, 12], [1, 12]], letters(2))).toEqual(['What has no date is only in the table.']); });
});
