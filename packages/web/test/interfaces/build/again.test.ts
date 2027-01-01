import type { DashboardItem, PageConfig } from '@toastable/shared';
import { describe, expect, it } from 'vitest';
import { begin, record, undo } from '../../../src/drafts/history.ts';
import type { History } from '../../../src/drafts/history.ts';
import { again, itemsIn, placeAgain } from '../../../src/interfaces/build/draft/again.ts';
import { dashboard, listPage, source, text } from './invented.ts';

/** "abc": three texts with these titles. */
const page = (titles: string): PageConfig => dashboard(...[...titles].map(text));
const change = (history: History<PageConfig>, make: (items: readonly DashboardItem[]) => DashboardItem[]): History<PageConfig> => record(history, dashboard(...make(itemsIn(history.now))), { label: '', at: 0 });
const move = (from: number, to: number) => (items: readonly DashboardItem[]): DashboardItem[] => { const one = items[from]; return one ? items.toSpliced(from, 1).toSpliced(to, 0, one) : [...items]; };
const resize = (index: number, width: number) => (items: readonly DashboardItem[]): DashboardItem[] => items.map((item, at) => (at === index ? { ...item, width } : item));
const drop = (index: number) => (items: readonly DashboardItem[]): DashboardItem[] => items.toSpliced(index, 1);
/** What the server sends says the same and is another object. */
const sent = (config: PageConfig) => itemsIn(structuredClone(config));

describe('an item of a dashboard is found again', () => {
  it('through everything that was done here since, also if it was changed on the way', () => {
    const first = page('abc');
    const history = [move(0, 2), resize(2, 9), move(2, 1)].reduce(change, begin(first));
    for (const items of [itemsIn(first), sent(first)]) expect([0, 1, 2].map((index) => again(history, { items, index }))).toEqual([1, 0, 2]);
  });
  it('also after an undo, and in a version from before', () => {
    const first = page('abc');
    const moved = change(begin(first), move(0, 2));
    expect(again(undo(moved), { items: itemsIn(moved.now), index: 2 })).toBe(0);
    expect(again(moved, { items: itemsIn(moved.now), index: 2 }, sent(first))).toBe(0);
  });
  it('after somebody else has moved, changed or added something', () => {
    const items = itemsIn(page('abc'));
    expect([0, 1, 2].map((index) => again(begin(page('xca')), { items, index }))).toEqual([2, null, 1]);
    expect(again(begin(dashboard(...resize(1, 9)(items))), { items, index: 1 })).toBe(1);
  });
  it('also if another one said the same until it was changed', () => {
    const first = page('aab');
    const second = { items: itemsIn(first), index: 1 };
    expect([again(change(begin(first), resize(1, 9)), second), again(change(begin(first), resize(0, 9)), second)]).toEqual([1, 1]);
    expect([0, 1, 2].map((index) => again(begin(dashboard(...resize(1, 9)(itemsIn(first)))), { items: sent(first), index }))).toEqual([0, 1, 2]);
  });
  it('nowhere once it is gone, or when it can\'t be told which one it is', () => {
    const first = page('abb');
    expect(again(change(begin(first), drop(1)), { items: itemsIn(first), index: 1 })).toBeNull();
    // Here it is known which of two was deleted. What somebody else has done isn't.
    expect(again(change(begin(first), drop(1)), { items: itemsIn(first), index: 2 })).toBe(1);
    expect(again(begin(page('ab')), { items: itemsIn(first), index: 2 })).toBeNull();
    expect(again(begin(page('bba')), { items: itemsIn(first), index: 2 })).toBe(1);
    expect([again(begin(first), { items: itemsIn(first), index: 7 }), again(begin(listPage(source(['title']))), { items: itemsIn(first), index: 0 })]).toEqual([null, null]);
  });
});
describe('a place among the others is found again', () => {
  const place = (was: string, now: string, from: number | null, to: number): number | null => placeAgain(begin(page(now)), itemsIn(page(was)), from, to);
  it('before the one that it was before', () => { expect([place('abcd', 'xabcd', null, 2), place('abcd', 'xabcd', 0, 2), place('abcd', 'bcda', 0, 1)]).toEqual([3, 3, 1]); });
  it('or behind the one that it was behind, and at the end behind everything', () => { expect([place('abcd', 'abd', null, 2), place('ab', 'abxy', null, 2), place('ab', 'abxy', 0, 1)]).toEqual([2, 4, 3]); });
  it('nowhere when both are gone', () => { expect(place('abcd', 'ad', null, 2)).toBeNull(); });
});
