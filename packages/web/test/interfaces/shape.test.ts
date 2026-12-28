import { describe, expect, it } from 'vitest';
import { barsOf, stacked } from '../../src/interfaces/dashboard/drawing/shape/bars.ts';
import { areApart, cut, labelsBelow } from '../../src/interfaces/dashboard/drawing/shape/labels.ts';
import { alone, areaPath, barPath, linePath } from '../../src/interfaces/dashboard/drawing/shape/paths.ts';
import { hintSpot, nearest, nextRow, rowAt, scrolledTo } from '../../src/interfaces/dashboard/drawing/shape/pointing.ts';
import { shareText, sliceAt, slicePath, slicesOf } from '../../src/interfaces/dashboard/drawing/shape/slices.ts';
import { axisSteps, rangeOf, scaleOf } from '../../src/interfaces/dashboard/drawing/shape/steps.ts';

/** Every letter is ten pixels wide. */
const width = (text: string): number => [...text].length * 10;
describe('steps of an axis', () => {
  it('are round and reach over all values', () => {
    expect(axisSteps([0, 87], 5, 'any')).toEqual([0, 50, 100]);
    expect(axisSteps([0, 0.3], 5, 'any')).toEqual([0, 0.1, 0.2, 0.3]);
    expect(axisSteps([-340, 640], 5, 'any')).toEqual([-500, 0, 500, 1000]);
    expect(axisSteps([102, 118], 5, 'any')).toEqual([100, 105, 110, 115, 120]);
  });
  it('don\'t cut records into pieces', () => { expect([axisSteps([0, 1], 5, 'whole'), axisSteps([0, 3], 5, 'whole')]).toEqual([[0, 1], [0, 1, 2, 3]]); });
  it('of time are those of a clock', () => {
    expect(axisSteps([0, 6000], 5, 'time')).toEqual([0, 1800, 3600, 5400, 7200]);
    // 400 hours: every hundred.
    expect(axisSteps([0, 1_440_000], 5, 'time')).toEqual([0, 360_000, 720_000, 1_080_000, 1_440_000]);
  });
  it('are never more than five, whatever the values are', () => {
    for (const kind of ['any', 'whole', 'time'] as const) for (const least of [0, -1, -7e5, -3e-4, 12]) for (let power = -6; power < 300; power += 7) {
      const high = 3.7 * 10 ** power;
      if (high <= least) continue;
      const steps = axisSteps([least, high], 5, kind);
      expect(steps.length).toBeLessThanOrEqual(5);
      // What is a billion times smaller than a step isn't seen.
      const unseen = ((steps[1] ?? 0) - (steps[0] ?? 0)) * 1.1e-9;
      expect(steps[0]).toBeLessThanOrEqual(least + unseen);
      expect(steps.at(-1)).toBeGreaterThanOrEqual(high - unseen);
    }
  });
  it('begin at zero for bars, and for lines unless that would flatten them', () => {
    expect([rangeOf([80, 100], true, 'any'), rangeOf([80, 100], false, 'any'), rangeOf([40, 100], false, 'any')]).toEqual([[0, 100], [80, 100], [0, 100]]);
    expect([rangeOf([-100, -80], true, 'any'), rangeOf([-100, -80], false, 'any'), rangeOf([-20, 100], false, 'any')]).toEqual([[-100, 0], [-100, -80], [-20, 100]]);
  });
  it('have some height even if all values are the same, or none is there', () => { expect([rangeOf([5, 5], false, 'any'), rangeOf([0], true, 'any'), rangeOf([null], true, 'time')]).toEqual([[0, 5], [0, 1], [0, 3600]]); });
  it('turn values into pixels inside the picture', () => { const scale = scaleOf([0, 10], 200, 0); expect([scale(0), scale(5), scale(10), scale(99)]).toEqual([200, 100, 0, 0]); });
});
describe('bars', () => {
  const up = scaleOf([-10, 10], 200, 0);
  it('are stacked on two sides of zero', () => { expect(stacked([[3, -2], [4, 5], [-1, -3]])).toEqual([[{ from: 0, to: 3 }, { from: 0, to: -2 }], [{ from: 3, to: 7 }, { from: 0, to: 5 }], [{ from: 0, to: -1 }, { from: -2, to: -5 }]]); });
  it('begin at zero, and only the last of a stack is round', () => {
    const bars = barsOf([[3], [4], [-1]], true, 100, up);
    // Ten pixels for one; the second begins two pixels later.
    expect(bars.map(({ from, to, isEnd }) => [from, to, isEnd])).toEqual([[100, 70, false], [68, 30, true], [100, 110, true]]);
  });
  it('stand beside each other in the middle of their row and never touch', () => {
    const [first, second] = barsOf([[5], [5]], false, 100, up);
    // Two of 24 with 2 between them are 50.
    expect([first?.at, first?.thick, second?.at]).toEqual([25, 24, 51]);
  });
  it('are seen even beside something very large, on the right side of zero', () => {
    const small = barsOf([[1e-9, -1e-9]], false, 10, up);
    expect(small.map(({ from, to }) => [from, to])).toEqual([[100, 98.5], [100, 101.5]]);
    expect(barsOf([[-1e-9]], false, 10, scaleOf([-10, 0], 200, 0))[0]).toMatchObject({ from: 0, to: 1.5 });
    // Lying bars go to the right.
    expect(barsOf([[1e-9]], false, 10, scaleOf([0, 10], 0, 200))[0]).toMatchObject({ from: 0, to: 1.5 });
  });
  it('are not there for zero and for nothing', () => { expect(barsOf([[0, null, 1]], false, 10, up).map(({ row }) => row)).toEqual([2]); });
  it('are square at zero and round at their end', () => {
    expect(barPath({ row: 0, series: 0, from: 100, to: 50, at: 10, thick: 20, isEnd: true }, false)).toBe('M10 100L10 54Q10 50 14 50L26 50Q30 50 30 54L30 100Z');
    expect(barPath({ row: 0, series: 0, from: 0, to: 50, at: 10, thick: 20, isEnd: false }, true)).toBe('M0 10L50 10L50 30L0 30Z');
  });
});
describe('lines', () => {
  const [a, b, c, d] = [{ x: 0, y: 1 }, { x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }];
  it('have a gap where there is no value, and a dot where a value stands alone', () => {
    expect(linePath([a, b, null, c, null, d])).toBe('M0 1L1 2');
    expect(alone([a, b, null, c, null, d])).toEqual([c, d]);
    expect(alone([a])).toEqual([a]);
  });
  it('have their area between them and the line below', () => { expect(areaPath([a, b, null], [{ x: 0, y: 9 }, { x: 1, y: 9 }, { x: 2, y: 9 }])).toBe('M0 1L1 2L1 9L0 9Z'); });
});
describe('a circle', () => {
  const circle = { x: 50, y: 50, outer: 50, inner: 0 };
  it('is shared by its values, clockwise from the top', () => { expect(slicesOf([1, 2, 1])).toEqual([{ from: 0, to: 0.25 }, { from: 0.25, to: 0.75 }, { from: 0.75, to: 1 }]); });
  it('works with nothing, values below zero and very large ones', () => { expect([slicesOf([0, 0]), slicesOf([-5, 5]), slicesOf([1e308, 1e308]).at(-1)]).toEqual([[{ from: 0, to: 0 }, { from: 0, to: 0 }], [{ from: 0, to: 0 }, { from: 0, to: 1 }], { from: 0.5, to: 1 }]); });
  it('knows which slice is at a place', () => {
    const slices = slicesOf([1, 2, 1]);
    expect([sliceAt(circle, slices, { x: 70, y: 30 }), sliceAt(circle, slices, { x: 50, y: 90 }), sliceAt(circle, slices, { x: 30, y: 30 }), sliceAt(circle, slices, { x: 1, y: 1 })]).toEqual([0, 1, 2, null]);
    expect(sliceAt({ ...circle, inner: 30 }, slices, { x: 55, y: 50 })).toBeNull();
  });
  it('is drawn whole if there is only one value', () => {
    expect(slicePath(circle, { from: 0, to: 1 })).toBe('M50 0A50 50 0 0 1 50 100A50 50 0 0 1 50 0Z');
    expect(slicePath({ ...circle, inner: 25 }, { from: 0, to: 1 })).toBe('M50 0A50 50 0 0 1 50 100A50 50 0 0 1 50 0ZM50 25A25 25 0 0 0 50 75A25 25 0 0 0 50 25Z');
    expect(slicePath(circle, { from: 0.5, to: 0.5 })).toBe('');
  });
  it('says shares that aren\'t wrong', () => { expect([shareText(1, 3), shareText(1, 5000), shareText(4999, 5000), shareText(3, 3), shareText(0, 3), shareText(0, 0)]).toEqual(['33%', '<1%', '>99%', '100%', '0%', '–']); });
});
describe('names', () => {
  it('are cut between letters, also those made of several signs', () => {
    expect([cut('Berlin', 60, width), cut('Berlin', 50, width), cut('Be rlin', 40, width), cut('Berlin', 5, width)]).toEqual(['Berlin', 'Berl…', 'Be…', '…']);
    expect(cut('👩‍👩‍👧abc', 60, width)).toBe('👩‍👩‍👧…');
  });
  it('are left out in even steps if they would touch', () => {
    // Four letters are 40 wide and need 10 between them, so 30 apart every second one fits.
    const labels = labelsBelow(['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee'], [20, 50, 80, 110, 140], { from: 0, to: 160 }, width, 100);
    expect(labels.map(({ text, x }) => [text, x])).toEqual([['aaaa', 20], ['cccc', 80], ['eeee', 140]]);
  });
  it('don\'t stick out at the edges', () => { expect(labelsBelow(['aaaa', 'bbbb'], [0, 200], { from: 0, to: 200 }, width, 100).map(({ x }) => x)).toEqual([20, 180]); });
  it('at the ends of lines need the height of a line between them', () => { expect([areApart([10, 40, 25], 15), areApart([10, 40, 24], 15)]).toEqual([true, false]); });
});
describe('pointing', () => {
  it('arrow keys go from row to row and stop at the ends', () => {
    expect([nextRow('ArrowRight', null, 5), nextRow('ArrowLeft', null, 5), nextRow('ArrowDown', 1, 5), nextRow('ArrowRight', 4, 5), nextRow('ArrowUp', 0, 5), nextRow('End', 0, 5), nextRow('PageDown', 1, 40), nextRow('a', 1, 5)]).toEqual([0, 4, 2, 4, 0, 4, 11, null]);
  });
  it('finds the row at a place, and the closest point of a line', () => { expect([rowAt(25, 10, 5), rowAt(-3, 10, 5), rowAt(99, 10, 5), nearest(14, [0, 10, 20]), nearest(16, [0, 10, 20])]).toEqual([2, 0, 4, 1, 2]); });
  it('scrolls only as far as needed', () => {
    // 200 high, with 40 around the place.
    expect([scrolledTo(100, 0, 200), scrolledTo(300, 0, 200), scrolledTo(100, 300, 200), scrolledTo(10, 50, 200)]).toEqual([0, 140, 60, 0]);
  });
  it('puts the hint beside the point and always in the window', () => {
    const [hint, room] = [{ width: 100, height: 40 }, { width: 400, height: 300 }];
    expect([hintSpot({ x: 50, y: 150 }, hint, room), hintSpot({ x: 350, y: 150 }, hint, room), hintSpot({ x: 50, y: 0 }, hint, room), hintSpot({ x: 60, y: 299 }, { width: 380, height: 40 }, room)])
      .toEqual([{ left: 64, top: 130 }, { left: 236, top: 130 }, { left: 64, top: 4 }, { left: 4, top: 256 }]);
  });
});
