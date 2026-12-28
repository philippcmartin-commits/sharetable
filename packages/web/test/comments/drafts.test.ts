import { beforeEach, expect, it, vi } from 'vitest';
import { arrived, dropDraft, editing, keepDraft, keptDraft, keyFor } from '../../src/comments/drafts.ts';
import { isPageHeld } from '../../src/state/leaving.ts';

vi.mock('../../src/state/session.ts', () => ({ signedInAs: () => ({ user: { id: 'usrA' } }) }));
beforeEach(() => { dropDraft('rec1'); dropDraft(editing('cmt1')); arrived('rec1'); });

it('holds the page while something is written and not sent', () => {
  expect(isPageHeld()).toBe(false);
  keepDraft('rec1', { text: 'Hi', people: [] });
  expect([isPageHeld(), keptDraft('rec1').text]).toEqual([true, 'Hi']);
  keepDraft('rec1', { text: ' ', people: [] });
  expect([isPageHeld(), keptDraft('rec1').text]).toEqual([false, '']);
});
it('a comment that is only opened for changing holds nothing, a changed one does, also when it is emptied', () => {
  const place = editing('cmt1');
  keepDraft(place, { text: 'Old', people: [], before: 'Old' });
  expect(isPageHeld()).toBe(false);
  keepDraft(place, { text: '', people: [], before: 'Old' });
  expect([isPageHeld(), keptDraft(place).before]).toEqual([true, 'Old']);
});
it('sends the same text with the same key until it has arrived, and another text with another one', () => {
  const first = keyFor('rec1', 'Hi');
  expect(keyFor('rec1', 'Hi')).toBe(first);
  expect(keyFor('rec2', 'Hi')).not.toBe(first);
  const second = keyFor('rec1', 'Hi there');
  expect(second).not.toBe(first);
  arrived('rec1');
  expect(keyFor('rec1', 'Hi there')).not.toBe(second);
});
