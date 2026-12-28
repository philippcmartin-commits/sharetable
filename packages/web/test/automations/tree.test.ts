import { describe, expect, it } from 'vitest';
import { copyStep } from '../../src/automations/draft/newStep.ts';
import { everyPlace, moveStep, placeBeside, placesFor, whyNotHere, whyNotMoved } from '../../src/automations/draft/places.ts';
import { TOP, changeStep, findStep, insertStep, removeStep } from '../../src/automations/draft/tree.ts';
import type { Level } from '../../src/automations/draft/tree.ts';
import { choose, draft, find, repeat, shown, step, update } from './invented.ts';

const inBranch = (id: string, branch: number): Level => ({ stepId: step(id), branch });
const inRepeat = (id: string): Level => ({ stepId: step(id), branch: null });
const big = draft(find('a'), update('b'), choose('c', [update('d'), repeat('e', [update('f')])], [update('g')]));

describe('changing the tree of steps', () => {
  it('finds a step with its place and the groups around it', () => {
    const found = findStep(big, step('f'));
    expect(found?.place).toEqual({ level: inRepeat('e'), index: 0 });
    expect(found?.around.map(({ id }) => id)).toEqual(['c', 'e']);
    expect(findStep(big, step('nobody'))).toBeNull();
  });
  it('adds and removes at any depth, and leaves the rest the same objects', () => {
    const after = insertStep(big, update('new'), { level: inBranch('c', 1), index: 1 });
    expect(shown(after.steps)).toBe('a b c[d e[f] | g new]');
    expect(after.steps[0]).toBe(big.steps[0]);
    expect(shown(removeStep(big, step('e')).steps)).toBe('a b c[d | g]');
    expect(shown(big.steps)).toBe('a b c[d e[f] | g]');
    expect(changeStep(big, step('nobody'), () => null)).toBe(big);
  });
  it('moves down in the same list, where the place counts before the step is taken out', () => {
    expect(shown(moveStep(big, step('a'), { level: TOP, index: 2 }).steps)).toBe('b a c[d e[f] | g]');
  });
  it('moves into a group and out of it', () => {
    expect(shown(moveStep(big, step('a'), { level: inRepeat('e'), index: 1 }).steps)).toBe('b c[d e[f a] | g]');
    expect(shown(moveStep(big, step('f'), { level: TOP, index: 0 }).steps)).toBe('f a b c[d e[] | g]');
  });
});
describe('where a step can go', () => {
  it('keeps a group at the end of its level', () => {
    expect(whyNotHere(big, { type: 'conditional' }, { level: TOP, index: 0 })).toContain('last step');
    expect(whyNotHere(draft(find('a')), { type: 'conditional' }, { level: TOP, index: 1 })).toBeNull();
    expect(whyNotHere(big, { type: 'findRecords' }, { level: TOP, index: 3 })).toContain('Nothing can follow a group');
    expect(whyNotHere(big, { type: 'conditional' }, { level: TOP, index: 3 })).toContain('Nothing can follow a group');
  });
  it('refuses a repeating group in another one, also with a group between or inside', () => {
    expect(whyNotHere(big, { type: 'repeat' }, { level: inRepeat('e'), index: 1 })).toContain('inside another one');
    expect(whyNotHere(big, { type: 'conditional' }, { level: inRepeat('e'), index: 1 })).toBeNull();
    expect(whyNotHere(draft(repeat('r', [choose('c', [])])), { type: 'repeat' }, { level: inBranch('c', 0), index: 0 })).toContain('inside another one');
    // The group that is moved has a repeating one inside of it.
    const two = draft(choose('outer', [repeat('r', [])], [choose('inner', [repeat('s', [])])]));
    expect(whyNotMoved(two, step('inner'), { level: inRepeat('r'), index: 0 })).toContain('inside another one');
  });
  it('refuses a group inside of itself', () => {
    expect(whyNotMoved(big, step('c'), { level: inRepeat('e'), index: 1 })).toContain('itself');
    expect(moveStep(big, step('c'), { level: inRepeat('e'), index: 1 })).toBe(big);
  });
  it('stops at 100 steps after each other', () => {
    const full = draft(...Array.from({ length: 100 }, (_, index) => find(`s${index}`)));
    expect(whyNotHere(full, { type: 'findRecords' }, { level: TOP, index: 0 })).toContain('100');
    expect(whyNotMoved(full, step('s3'), { level: TOP, index: 50 })).toBeNull();
  });
  it('knows every place from top to bottom', () => {
    expect(everyPlace(draft(find('a'), choose('c', [], [update('d')])))).toEqual([
      { level: TOP, index: 0 }, { level: TOP, index: 1 }, { level: inBranch('c', 0), index: 0 }, { level: inBranch('c', 1), index: 0 }, { level: inBranch('c', 1), index: 1 }, { level: TOP, index: 2 },
    ]);
  });
  it('walks with the keyboard through all groups and back', () => {
    let now = draft(find('a'), choose('c', [update('d')], [update('g')]));
    const seen: string[] = [];
    for (let place = placeBeside(now, step('a'), 1); place; place = placeBeside(now, step('a'), 1)) { now = moveStep(now, step('a'), place); seen.push(shown(now.steps)); }
    expect(seen).toEqual(['c[a d | g]', 'c[d a | g]', 'c[d | a g]', 'c[d | g a]']);
    const back: string[] = [];
    for (let place = placeBeside(now, step('a'), -1); place; place = placeBeside(now, step('a'), -1)) { now = moveStep(now, step('a'), place); back.push(shown(now.steps)); }
    expect(back).toEqual(['c[d | a g]', 'c[d a | g]', 'c[a d | g]', 'a c[d | g]']);
  });
  it('offers a group only the ends of levels without one', () => {
    const { places, now } = placesFor(big, step('e'));
    expect(places).toEqual([{ level: inBranch('c', 0), index: 1 }, { level: inBranch('c', 1), index: 1 }]);
    expect(now).toBe(0);
  });
});
describe('copying a step', () => {
  it('gives new IDs, and turns values from inside to the copy', () => {
    const loop = repeat('stpLoop', [update('stpIn', { recordId: { k: 'item', loop: 'stpLoop', path: ['id'] }, fields: { fldTitle: { k: 'ref', from: 'stpBefore',
      path: ['id'] }, fldA: { k: 'value', value: 'stpLoop' } } })]);
    const copy = copyStep(loop);
    if (copy.type !== 'repeat' || copy.steps[0]?.type !== 'updateRecord') throw new Error('It is another kind of step');
    expect(copy.id).toMatch(/^stp[A-Za-z0-9]{14}$/);
    expect(copy.steps[0].id).not.toBe('stpIn');
    expect(copy.steps[0].recordId).toEqual({ k: 'item', loop: copy.id, path: ['id'] });
    // From outside of the copy, and a text that only looks like an ID.
    expect(copy.steps[0].fields).toEqual({ fldTitle: { k: 'ref', from: 'stpBefore', path: ['id'] }, fldA: { k: 'value', value: 'stpLoop' } });
  });
});
