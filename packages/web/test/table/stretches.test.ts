import { describe, expect, it } from 'vitest';
import { distanceTo, farthest, gapsIn, piecesOf } from '../../src/table/stretches.ts';

const without = (...places: number[]) => (place: number) => !places.includes(place);
describe('stretches of a list', () => {
  it('finds what is missing, also in the middle and at the end', () => {
    expect(gapsIn([[2, 8]], 0, 100, without(4, 5, 7))).toEqual([[4, 6], [7, 8]]);
    expect(gapsIn([[95, 98]], 10, 100, () => false)).toEqual([[85, 100]]);
    expect(gapsIn([[3, 5]], 10, 100, () => false)).toEqual([[0, 15]]);
    expect(gapsIn([[3, 5]], 10, 0, () => false)).toEqual([]);
  });
  it('names no place twice when stretches touch', () => { expect(gapsIn([[0, 10], [12, 20]], 3, 100, () => false)).toEqual([[0, 13], [13, 23]]); });
  it('cuts into pieces of one answer', () => { expect(piecesOf([[0, 5], [10, 12]], 2)).toEqual([[0, 2], [2, 4], [4, 5], [10, 12]]); });
  it('forgets what is furthest away, and nothing that is near', () => { expect([farthest([1, 10, 25, 90, 60], [[8, 12], [50, 55]], 5, 2), farthest([9, 13, 60], [[8, 12]], 5, 9)]).toEqual([[90, 25], [60]]); });
  it('knows how far away a place is', () => {
    expect([distanceTo([[10, 20], [40, 50]], 15), distanceTo([[10, 20], [40, 50]], 20), distanceTo([[10, 20], [40, 50]], 33), distanceTo([[10, 20]], 4)]).toEqual([0, 1, 7, 6]);
  });
});
