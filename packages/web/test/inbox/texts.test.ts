import { describe, expect, it } from 'vitest';
import { mentionOf, newId } from '@toastable/shared';
import type { BaseDescription, Id, InboxEntry, InboxRecord, InterfaceSummary } from '@toastable/shared';
import { badge, bellLabel, excerpt, joined, sentence, withRead } from '../../src/inbox/texts.ts';
import { titleOf } from '../../src/shell/useTitle.ts';
import { basePlace, interfacePlace } from '../../src/state/place.ts';

const ada = { id: newId('user'), name: 'Ada Lund' };
const entry = (more: Partial<InboxEntry> = {}): InboxEntry => ({ id: newId('notification'), reason: 'mention', at: '2026-01-01T00:00:00.000Z', read: false, by: ada, comment: null, field: null, ...more });
const record = (more: Partial<InboxRecord> = {}): InboxRecord => ({
  baseId: newId('base'), baseName: 'B', tableId: newId('table'), tableName: 'T', recordId: newId('record'), name: 'R', muted: false, unread: 1, total: 1, entries: [entry()], ...more });

describe('what the inbox says', () => {
  it('has a sentence for every reason, also without a person', () => {
    const field = { id: newId('field'), name: 'Lead' };
    expect((['mention', 'reply', 'comment'] as const).map((reason) => sentence(entry({ reason })))).toEqual(['Ada Lund mentioned you', 'Ada Lund replied to you', 'Ada Lund wrote a comment']);
    expect(sentence(entry({ reason: 'comment', by: null }))).toBe('Someone wrote a comment');
    expect(sentence(entry({ reason: 'assigned', field }))).toBe('Ada Lund put you into "Lead"');
    expect(sentence(entry({ reason: 'assigned', by: null }))).toBe('You were put into a field for people');
    expect(sentence(entry({ reason: 'assigned', by: null, field, link: 'For Harbour' }))).toBe('Somebody with the link “For Harbour” put you into "Lead"');
  });
  it('shows a comment with names on one line', () => {
    const comment = { id: newId('comment'), replyTo: null, text: `Hi ${mentionOf(ada.id)},\n\nlook **here**`, mentions: [ada] };
    expect(excerpt(entry({ comment }))).toBe('Hi @Ada Lund, look here');
    expect(excerpt(entry())).toBe('');
  });
  it('shortens the number, but not for a screen reader', () => { expect([badge(7), badge(100), bellLabel(100), bellLabel(0)]).toEqual(['7', '99+', 'Notifications, 100 unread', 'Notifications']); });
});
describe('the list after something was read', () => {
  const [a, b] = [record(), record()];
  it('marks one record or all, and keeps the order', () => {
    expect(withRead([a, b], b).map(({ unread, entries }) => [unread, entries[0]?.read])).toEqual([[1, false], [0, true]]);
    expect(withRead([a, b], null).map(({ unread }) => unread)).toEqual([0, 0]);
  });
  it('takes a record only once', () => { const c = record(); expect(joined([a, b], [{ ...a, unread: 0 }, c])).toEqual([a, b, c]); });
});
it('names the tab after what is open', () => {
  const [baseId, tableId] = [newId('base'), newId('table')];
  const base = { id: baseId, name: 'Shop', tables: [{ id: tableId, name: 'Orders' }] } as unknown as BaseDescription;
  expect(titleOf(basePlace(baseId, { tableId }), base, 2)).toBe('(2) Orders · Shop · Toastable');
  expect(titleOf(basePlace(baseId), base, 0)).toBe('Shop · Toastable');
  expect(titleOf({ page: 'home' }, base, 0)).toBe('Toastable');
  const interfaces = [{ id: 'itfA', name: 'Portal', pages: [{ id: 'pagA', name: 'Welcome' }] }] as unknown as InterfaceSummary[];
  expect(titleOf(interfacePlace(baseId, { interfaceId: 'itfA' as Id<'interface'>, pageId: 'pagA' as Id<'page'> }), null, 1, interfaces)).toBe('(1) Welcome · Portal · Toastable');
});
