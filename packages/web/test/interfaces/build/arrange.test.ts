import { describe, expect, it } from 'vitest';
import { heightAt, heightBeside, moved, widthAt, widthIn, scaleFor } from '../../../src/interfaces/build/dashboard/arrange.ts';

describe('moving', () => {
  it('to a place, and never beyond the ends', () => {
    expect([moved(['a', 'b', 'c'], 0, 2), moved(['a', 'b', 'c'], 2, 0), moved(['a', 'b', 'c'], 1, 9), moved(['a', 'b', 'c'], 0, -1)].map((all) => all.join(''))).toEqual(['bca', 'cab', 'acb', 'abc']);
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
