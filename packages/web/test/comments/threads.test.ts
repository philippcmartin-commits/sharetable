import { describe, expect, it } from 'vitest';
import type { ReadComment } from '@sharetable/shared';
import { authorsOf } from '../../src/comments/authors.ts';
import { BODY_OF, choiceOf, levelText } from '../../src/comments/levels.ts';
import { joined, threadsOf } from '../../src/comments/threads.ts';

const one = (id: string, replyTo: string | null = null): ReadComment => ({ id, replyTo }) as ReadComment;
describe('threadsOf', () => {
  it('puts the oldest first, in threads and in replies', () => {
    const { threads, isTorn } = threadsOf([one('e', 'a'), one('d'), one('c', 'a'), one('a')]);
    expect(threads.map(({ first, replies }) => [first.id, ...replies.map(({ id }) => id)])).toEqual([['a', 'c', 'e'], ['d']]);
    expect(isTorn).toBe(false);
  });
  it('says when the first comment of a reply is missing', () => { expect(threadsOf([one('c', 'a')])).toEqual({ threads: [], isTorn: true }); });
  it('joins pages that overlap', () => { expect(joined([[one('c'), one('b')], [one('b'), one('a')]]).map(({ id }) => id)).toEqual(['c', 'b', 'a']); });
});
it('offers the other authors once and by name, for pages without a list of people', () => {
  const by = (id: string, name: string, own = false): ReadComment => ({ ...one(`c${id}`), own, author: { id, name } }) as unknown as ReadComment;
  const removed = { ...one('x'), own: false, author: null };
  expect(authorsOf([by('b', 'Ben'), by('me', 'Cem', true), removed, by('a', 'Ada'), by('b', 'Ben')])).toEqual([{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Ben' }]);
});
describe('levels', () => {
  it.each(['base', 'mentions', 'comments', 'nothing'] as const)('%s is read as it was set', (choice) => { expect(choiceOf(BODY_OF[choice])).toBe(choice); });
  it.each([['off', true, 'Muted'], ['all', false, 'Every comment'], ['following', true, 'Every comment'], ['following', false, 'Mentions only'], ['mentions', true, 'Mentions only']] as const)(
    '%s, following %s: %s', (effective, following, text) => { expect(levelText({ effective, following })).toBe(text); });
});
