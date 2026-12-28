import { describe, expect, it } from 'vitest';
import { dropPlace, heightAt, heightBeside, moved, placeAfterDrop, widthAt, widthIn, scaleFor } from '../../../src/interfaces/build/dashboard/arrange.ts';

/** Two in the first line, one over the whole second one. */
const boxes = [{ left: 0, top: 0, right: 100, bottom: 50 }, { left: 110, top: 0, right: 210, bottom: 80 }, { left: 0, top: 90, right: 210, bottom: 200 }];

describe('moving', () => {
  it('to a place, and never beyond the ends', () => {
    expect([moved(['a', 'b', 'c'], 0, 2), moved(['a', 'b', 'c'], 2, 0), moved(['a', 'b', 'c'], 1, 9), moved(['a', 'b', 'c'], 0, -1)].map((all) => all.join(''))).toEqual(['bca', 'cab', 'acb', 'abc']);
  });
  it('lets go before the one whose left half is below the pointer, or behind it', () => {
    expect([[10, 10], [90, 10], [190, 10], [10, 150], [190, 150], [50, 500]].map(([x = 0, y = 0]) => dropPlace(boxes, x, y))).toEqual([0, 1, 2, 2, 3, 3]);
  });
  it('counts the place without the one that moves', () => {
    const drop = (from: number, between: number): string => moved(['a', 'b', 'c'], from, placeAfterDrop(from, between)).join('');
    expect([drop(0, 0), drop(0, 1), drop(0, 2), drop(0, 3), drop(2, 0), drop(2, 2)]).toEqual(['abc', 'abc', 'bac', 'bca', 'cab', 'abc']);
  });
});
describe('sizes', () => {
  it('between two and twelve columns', () => { expect([-3, 1, 2, 7.4, 12, 40].map(widthIn)).toEqual([2, 2, 2, 7, 12, 12]); });
  it('follow the right edge', () => {
    // 12 columns of 90 with gaps of 10: an item of 3 columns ends at 290.
    const grid = { width: 1190, gap: 10 };
    expect([290, 335, 345, 1190, 5000].map((x) => widthAt(x, 0, grid))).toEqual([3, 3, 4, 12, 12]);
    expect(widthAt(790, 500, grid)).toBe(3);
  });
  it('the nearest of three heights, however large the page is drawn', () => {
    expect([100, 240, 250, 400, 430, 900].map((pixels) => heightAt(pixels, { height: 'medium', pixels: 320 }))).toEqual(['low', 'low', 'medium', 'medium', 'high', 'high']);
    expect(heightAt(125, { height: 'low', pixels: 84 })).toBe('medium');
  });
  it('one step higher or lower', () => { expect([heightBeside('low', -1), heightBeside('low', 1), heightBeside('high', 1)]).toEqual(['low', 'medium', 'high']); });
});
describe('how large a dashboard is drawn', () => {
  it('smaller where there is too little room for the lines that readers get, and as on a phone where nobody could read it', () => {
    expect([80, 66, 41, 39, 24].map(scaleFor)).toEqual([1, 1, 0.62, 1, 1]);
  });
});
