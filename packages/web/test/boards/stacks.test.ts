import { describe, expect, it } from 'vitest';
import type { FieldDescription, ListGroup, ListHead } from '@sharetable/shared';
import { columnCount, nextIndex } from '../../src/boards/gallery/columns.ts';
import { NONE, keyOf, stacksOf, stretchesOf } from '../../src/boards/kanban/stacks.ts';

const [planned, busy, done] = [{ id: 'selA', name: 'Planned', color: 'blue' }, { id: 'selB', name: 'Busy', color: 'red' }, { id: 'selC', name: 'Done', color: 'green' }];
const field = { id: 'fldS', type: 'singleSelect', options: { options: [planned, busy, done] } } as unknown as FieldDescription;
const link = { id: 'fldL', type: 'link', options: { single: true } } as unknown as FieldDescription;
const group = (value: unknown, start: number, count: number, level = 0) => ({ value, start, count, level, summaries: {} }) as unknown as ListGroup;

describe('stacks', () => {
  it('one for each option in its order, also without records, and last the one without a value', () => {
    const stacks = stacksOf(field, [group(null, 0, 3), group(planned, 3, 5), group(done, 8, 2)]);
    expect(stacks.map(({ key, name, start, count }) => [key, name, start, count])).toEqual([['selA', 'Planned', 3, 5], ['selB', 'Busy', 0, 0], ['selC', 'Done', 8, 2], [NONE, 'Empty', 0, 3]]);
    expect(stacks.map(({ hue }) => hue)).toEqual(['blue', 'red', 'green', undefined]);
  });
  it('an option that is gone in the meantime keeps its records in sight', () => {
    expect(stacksOf(field, [group({ id: 'selX', name: 'Old', color: 'gray' }, 0, 1)]).map(({ name, count }) => [name, count])).toEqual([['Planned', 0], ['Busy', 0], ['Done', 0], ['Old', 1], ['Empty', 0]]);
  });
  it('linked records are lists of one', () => {
    const stacks = stacksOf(link, [group([{ id: 'recA', name: 'Harbour' }], 0, 4), group([{ id: 'recB', name: '' }], 4, 1)]);
    expect(stacks.map(({ key, name, value }) => [key, name, value])).toEqual([['recA', 'Harbour', [{ id: 'recA', name: 'Harbour' }]], ['recB', 'Unnamed record', [{ id: 'recB', name: '' }]], [NONE, 'Empty', null]]);
    expect([keyOf(null), keyOf([]), keyOf(planned)]).toEqual([NONE, NONE, 'selA']);
  });
  it('ask for the visible cards where they stand in the list', () => {
    const head = { groups: [group(planned, 0, 100), group(done, 100, 12)] } as unknown as ListHead;
    // 95 to 110 within 100 cards is 85 to 100, because the stack got shorter.
    expect(stretchesOf(field, head, new Map([['selA', [95, 110]], ['selB', [0, 8]], ['selC', [0, 20]]]))).toEqual([[85, 100], [100, 112]]);
    expect(stretchesOf(field, head, new Map())).toEqual([]);
  });
});
describe('a gallery', () => {
  // Three cards of 240 with two gaps of 12 are 744 wide.
  it('has as many columns as fit', () => { expect([100, 366, 491, 492, 743, 744].map(columnCount)).toEqual([1, 1, 1, 2, 2, 3]); });
  it('moves with the arrow keys', () => {
    const size = { count: 8, columns: 3, page: 2 };
    const go = (key: string, from: number) => nextIndex(key, from, size);
    expect([go('ArrowRight', 0), go('ArrowRight', 7), go('ArrowLeft', 0), go('ArrowDown', 1), go('ArrowUp', 1), go('ArrowUp', 5)]).toEqual([1, 7, 0, 4, 1, 2]);
    // The last row has two cards: 6 and 7.
    expect([go('ArrowDown', 5), go('ArrowDown', 6), go('PageDown', 0), go('PageUp', 7), go('Home', 5), go('End', 0), go('a', 0)]).toEqual([7, 6, 6, 1, 0, 7, null]);
  });
});
