import { describe, expect, it } from 'vitest';
import type { ListGroup } from '@sharetable/shared';
import { Lines } from '../../src/grid/lines.ts';

const heights = { record: 10, group: 20 };
const group = (level: number, value: string, start: number, count: number): ListGroup => ({ level, value, start, count, summaries: [] });
/** A: a1 (0, 1), a2 (2). B: b1 (3, 4, 5). */
const groups = [group(0, 'A', 0, 3), group(1, 'a1', 0, 2), group(1, 'a2', 2, 1), group(0, 'B', 3, 3), group(1, 'b1', 3, 3)];
const make = (closed: string[] = [], canAdd = false) => new Lines({ count: 6, groups, closed: new Set(closed), heights, canAdd });
const short = (lines: Lines, from = 0, to = Infinity) => lines.between(from, to).map((line) => `${line.top} ${line.kind === 'record' ? line.place : line.kind === 'group' ? line.group.value : '+'}`);

describe('lines of a grid', () => {
  it('without groups finds any stretch of a long list', () => {
    const lines = new Lines({ count: 50_000, groups: null, closed: new Set(), heights, canAdd: true });
    expect([lines.height, lines.shown]).toEqual([500_010, 50_000]);
    expect(short(lines, 250_005, 250_021)).toEqual(['250000 25000', '250010 25001', '250020 25002']);
    expect(short(lines, 499_990, 500_010)).toEqual(['499990 49999', '500000 +']);
    expect([(lines.lineOf({ place: 49_999 })?.top ?? null), (lines.lineOf({ place: 50_000 })?.top ?? null), lines.step(3, 7), lines.step(3, -50_000), lines.step(3, 50_000)]).toEqual([499_990, null, 10, 0, 49_999]);
  });
  it('puts records below the innermost group', () => {
    expect(short(make())).toEqual(['0 A', '20 a1', '40 0', '50 1', '60 a2', '80 2', '90 B', '110 b1', '130 3', '140 4', '150 5']);
    expect(short(make(), 55, 85)).toEqual(['50 1', '60 a2', '80 2']);
    expect(short(make(), -100, 25)).toEqual(['0 A', '20 a1']);
    expect(make().height).toBe(160);
  });
  it('closes one group and everything inside of it', () => {
    const lines = make(['"A"']);
    expect(short(lines)).toEqual(['0 A', '20 B', '40 b1', '60 3', '70 4', '80 5']);
    expect([lines.shown, (lines.lineOf({ place: 1 })?.top ?? null), (lines.lineOf({ place: 4 })?.top ?? null)]).toEqual([3, null, 70]);
    expect(short(make(['"A"\n"a1"']))).toEqual(['0 A', '20 a1', '40 a2', '60 2', '70 B', '90 b1', '110 3', '120 4', '130 5']);
  });
  it('steps over closed groups, also from inside of one', () => {
    const lines = make(['"A"\n"a2"']);
    expect([lines.step(1, 1), lines.step(3, -1), lines.step(2, 1), lines.step(2, -1), lines.places(0, 4)]).toEqual([3, 1, 3, 1, [0, 1, 3, 4]]);
  });
  it('gives every line a number for screen readers, heads of groups included', () => {
    const lines = make(['"A"\n"a2"'], true);
    expect(lines.between(0, Infinity).map((line) => line.row)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect([lines.rows, lines.lineOf({ place: 4 })?.row, lines.lineOf({ key: '"B"' })?.row, lines.lineOf({ place: 2 }), lines.lineOf({ key: 'x' })]).toEqual([11, 10, 7, null, null]);
    expect(new Lines({ count: 50_000, groups: null, closed: new Set(), heights, canAdd: true }).rows).toBe(50_001);
  });
  it('goes line by line, also onto the heads of groups', () => {
    const lines = make(['"A"\n"a2"'], true);
    const seen: unknown[] = [];
    for (let stop = lines.beside({ key: '"A"' }, 1); stop; stop = lines.beside(stop, 1)) seen.push('key' in stop ? stop.key.split('\n').at(-1) : stop.place);
    expect(seen).toEqual(['"a1"', 0, 1, '"a2"', '"B"', '"b1"', 3, 4, 5]);
    expect([lines.beside({ place: 3 }, -1), lines.beside({ key: '"A"\n"a2"' }, -1), lines.beside({ key: '"A"' }, -1)]).toEqual([{ key: '"B"\n"b1"' }, { place: 1 }, null]);
  });
  it('has nothing to step to when all are closed or there are none', () => {
    expect(make(['"A"', '"B"']).step(0, 1)).toBe(-1);
    const empty = new Lines({ count: 0, groups: null, closed: new Set(), heights, canAdd: true });
    expect([empty.step(0, 1), short(empty)]).toEqual([-1, ['0 +']]);
  });
});
