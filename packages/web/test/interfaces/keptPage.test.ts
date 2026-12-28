import { describe, expect, it } from 'vitest';
import type { PageView } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { isWorthAWord, noPage, withError, withPage } from '../../src/interfaces/keptPage.ts';

const page = (description: string, access = 'editable', more: object = {}) => ({ id: 'pagA', config: { type: 'list', description }, parts: [{ table: { fields: [{ id: 'fldA', access }] } }], ...more }) as unknown as PageView;
const failed = (code: ConstructorParameters<typeof ApiError>[0]) => new ApiError(code, 'No');
const first = withPage(noPage('a'), page('one'), true);

describe('a page that changes while it is open', () => {
  it('is taken over at once when nobody writes', () => {
    expect(first.page).toEqual(page('one'));
    expect(withPage(first, page('two'), false)).toEqual({ key: 'a', page: page('two'), error: null, isGone: false, newer: null });
  });
  it('waits while somebody writes, and a third version takes the place of the second', () => {
    const waiting = withPage(first, page('two'), true);
    expect([waiting.page, waiting.newer]).toEqual([page('one'), page('two')]);
    expect(withPage(waiting, page('three'), true).newer).toEqual(page('three'));
    // Published again as it was.
    expect(withPage(waiting, page('one'), true).newer).toBeNull();
  });
  it('waits also when only a right is another one, because the editor would go away with what is in it', () => {
    expect(withPage(first, page('one', 'readOnly'), true)).toMatchObject({ page: page('one'), newer: page('one', 'readOnly') });
  });
  it('keeps the same object when nothing is different, so that nothing is drawn anew', () => { expect(withPage(first, page('one'), false).page).toBe(first.page); });
});
describe('a page that can not be fetched', () => {
  it('goes when it is gone, unless somebody writes', () => {
    for (const code of ['notFound', 'notAllowed'] as const) {
      expect(withError(first, failed(code), false)).toMatchObject({ page: null, isGone: true });
      expect(withError(first, failed(code), true)).toMatchObject({ page: page('one'), isGone: true, newer: null });
    }
    expect(withPage(withError(first, failed('notFound'), true), page('one'), true).isGone).toBe(false);
  });
  it('stays while the server is away', () => {
    expect(withError(first, failed('offline'), false)).toBe(first);
    expect(withError(noPage('a'), failed('offline'), false)).toMatchObject({ page: null, isGone: false, error: expect.any(ApiError) as unknown });
  });
});
it('says something only to readers, and only when the page looks different', () => {
  expect(isWorthAWord(page('one'), page('two'))).toBe(true);
  expect(isWorthAWord(page('one'), page('one', 'readOnly'))).toBe(false);
  expect(isWorthAWord(null, page('two'))).toBe(false);
  expect(isWorthAWord(page('one'), page('two', 'editable', { revision: '3' }))).toBe(false);
});
