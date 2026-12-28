import { describe, expect, it } from 'vitest';
import { Lines } from '../../src/grid/lines.ts';
import { blockOf, followed, moveFor, moved, only } from '../../src/grid/selection.ts';

const lines = new Lines({ count: 100, groups: null, closed: new Set(), heights: { record: 10, group: 20 }, canAdd: false });
const press = (key: string, more: { shiftKey?: boolean; ctrlKey?: boolean } = {}) => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, ...more });
const go = (place: number, column: number, key: string, more = {}) => {
  const move = moveFor(press(key, more), 20);
  return move && moved(only({ place, column }), move, lines, 5);
};
describe('moving with the keyboard', () => {
  it.each([
    ['ArrowDown', {}, [6, 2]], ['ArrowUp', {}, [4, 2]], ['ArrowLeft', {}, [5, 1]], ['ArrowRight', {}, [5, 3]], ['PageDown', {}, [25, 2]], ['PageUp', {}, [0, 2]], ['Home', {}, [5, 0]], ['End', {}, [5, 4]],
    ['ArrowDown', { ctrlKey: true }, [99, 2]], ['Home', { ctrlKey: true }, [0, 0]], ['End', { ctrlKey: true }, [99, 4]], ['Tab', {}, [5, 3]], ['Tab', { shiftKey: true }, [5, 1]],
  ] as const)('%s %j', (key, more, [place, column]) => { expect(go(5, 2, key, more)).toEqual(only({ place, column })); });
  it('Shift keeps the other corner', () => {
    const selection = go(5, 2, 'PageDown', { shiftKey: true });
    expect(selection).toEqual({ active: { place: 25, column: 2 }, anchor: { place: 5, column: 2 } });
    expect(selection && blockOf(selection)).toEqual({ top: 5, bottom: 25, left: 2, right: 2 });
  });
  it('leaves other keys alone', () => { expect(go(5, 2, 'a')).toBeNull(); });
});
describe('when columns come, go or move', () => {
  const spot = (column: number) => ({ place: 5, column });
  const block = (from: number, to: number) => ({ active: spot(from), anchor: spot(to) });
  it('the chosen cell stays on its field', () => {
    expect(followed(only(spot(2)), ['a', 'b', 'c'], ['a', 'new', 'b', 'c'])).toEqual(only(spot(3)));
    expect(followed(only(spot(1)), ['a', 'b', 'c'], ['a', 'c', 'b'])).toEqual(only(spot(2)));
    expect(followed(only(spot(2)), ['a', 'b', 'c'], ['a', 'b'])).toEqual(only(spot(1)));
    expect(followed(only(spot(0)), ['a'], [])).toBeNull();
  });
  it('a block never takes in a field that was not in it', () => {
    expect(followed(block(0, 1), ['a', 'b', 'c'], ['x', 'a', 'b', 'c'])).toEqual(block(1, 2));
    expect(followed(block(0, 1), ['a', 'b', 'c'], ['a', 'c', 'b'])).toEqual(only(spot(0)));
  });
});
