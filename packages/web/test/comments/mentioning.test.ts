import { describe, expect, it } from 'vitest';
import { draftOf, leftOf, mention, peopleFor, sent, typed, wordAt } from '../../src/comments/mentioning.ts';

const [ben, bend, ana, ben2] = [
  { id: 'usrAAAAAAAAAAAAAA', name: 'Ben' }, { id: 'usrBBBBBBBBBBBBBB', name: 'Ben Okoye' }, { id: 'usrCCCCCCCCCCCCCC', name: 'Ana Ben' }, { id: 'usrDDDDDDDDDDDDDD', name: 'Ben' },
] as const;

describe('wordAt', () => {
  it.each<[string, number, { from: number; word: string } | null]>([
    ['@', 1, { from: 0, word: '' }], ['Hi @be', 6, { from: 3, word: 'be' }], ['Hi @Ben Ok there', 10, { from: 3, word: 'Ben Ok' }], ['(@a', 3, { from: 1, word: 'a' }],
    ['ada@example', 11, null], ['no', 2, null], ['@a\nb', 4, null],
  ])('%j at %i', (text, cursor, expected) => { expect(wordAt(text, cursor)).toEqual(expected); });
});
describe('peopleFor', () => {
  it('takes the beginnings of all parts of a name', () => {
    expect(peopleFor([ana, ben, bend], 'be').map(({ name }) => name)).toEqual(['Ben', 'Ben Okoye', 'Ana Ben']);
    expect(peopleFor([ana, ben, bend], 'en')).toEqual([]);
    expect(peopleFor([ana, bend], '')).toHaveLength(2);
  });
  it('stops after a whole name and a space', () => { expect(peopleFor([bend], 'Ben Okoye ')).toEqual([]); expect(peopleFor([bend], 'Ben ')).toEqual([bend]); });
});
it('puts the name in and the cursor behind it', () => {
  expect(mention({ text: 'Hi @be there', people: [] }, 3, 6, bend)).toEqual({ draft: { text: 'Hi @Ben Okoye there', people: [{ ...bend, at: 3 }] }, cursor: 14 });
});
describe('sent', () => {
  it('takes the longest name, and only whole ones', () => {
    expect(sent({ text: '@Ben Okoye and @Ben, not @Bend or a@Ben', people: [ben, bend] })).toBe(`@[${bend.id}] and @[${ben.id}], not @Bend or a@Ben`);
  });
  it('knows two people with the same name by their place', () => { expect(sent({ text: '@Ben @Ben', people: [{ ...ben, at: 5 }, { ...ben2, at: 0 }] })).toBe(`@[${ben2.id}] @[${ben.id}]`); });
  it('mentions nobody rather than the wrong one of two', () => { expect(sent({ text: '@Ben', people: [ben, ben2] })).toBe('@Ben'); });
  it('takes the one who was chosen last, after the other one was deleted', () => {
    let { draft } = mention({ text: '@be', people: [] }, 0, 3, ben);
    draft = typed(draft, '', 0);
    draft = typed(draft, 'Hi @be', 6);
    ({ draft } = mention(draft, 3, 6, ben2));
    expect(sent(draft)).toBe(`Hi @[${ben2.id}] `);
  });
  it('leaves a name that nobody was chosen for', () => { expect(sent({ text: '@Ben', people: [] })).toBe('@Ben'); });
});
it('comes back the same after changing nothing', () => {
  const text = `Ask @[${bend.id}] or @[${ben.id}] or @[usrZZZZZZZZZZZZZZ].`;
  const draft = draftOf(text, [ben, bend]);
  expect(draft.text).toBe('Ask @Ben Okoye or @Ben or @[usrZZZZZZZZZZZZZZ].');
  expect(sent(draft)).toBe(text);
});
describe('typed', () => {
  const at = (...places: (number | undefined)[]) => places.map((place) => (place === undefined ? ben : { ...ben, at: place }));
  const draft = { text: 'A @Ben B @Ben', people: at(2, 9) };
  it.each<[string, string, number, (number | undefined)[]]>([
    ['before all of them', 'AA @Ben B @Ben', 1, [3, 10]], ['between them', 'A @Ben and B @Ben', 11, [2, 13]], ['behind them', 'A @Ben B @Ben!', 14, [2, 9]], ['right behind one', 'A @Benx B @Ben', 7, [2, 10]],
    ['inside one', 'A @Bern B @Ben', 6, [undefined, 10]], ['over one', 'A  B @Ben', 2, [undefined, 5]], ['nothing left between them', 'A @Ben @Ben', 7, [2, 7]], ['everything', '', 0, [undefined, undefined]],
    ['with the cursor somewhere else', 'AA @Ben B @Ben', 14, [3, 10]],
  ])('%s', (_, text, cursor, places) => { expect(typed(draft, text, cursor)).toEqual({ text, people: at(...places) }); });
});
it('knows from the cursor which of two equal names was deleted', () => {
  const twice = { text: '@Ben @Ben ', people: [{ ...ben, at: 0 }, { ...ben2, at: 5 }] };
  expect(typed(twice, '@Ben ', 0).people).toEqual([ben, { ...ben2, at: 0 }]);
  expect(typed(twice, '@Ben ', 5).people).toEqual([{ ...ben, at: 0 }, ben2]);
});
describe('leftOf', () => {
  const was = { text: 'Hello', people: [] };
  it('is nothing when nothing was typed meanwhile', () => { expect(leftOf(was, was).text).toBe(''); });
  it('is what was typed behind it, with who is meant', () => {
    const now = { text: 'Hello and @Ben', people: [{ ...ben, at: 10 }] };
    expect(leftOf(now, was)).toEqual({ text: 'and @Ben', people: [{ ...ben, at: 4 }] });
  });
  it('is all of it when the text was changed', () => { expect(leftOf({ text: 'Hallo', people: [] }, was).text).toBe('Hallo'); });
});
