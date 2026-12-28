import { describe, expect, it } from 'vitest';
import { INBOX_ENTRIES, INBOX_PAGE, INBOX_TEXT } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { markRead } from '../../src/data/notifications/inbox.ts';
import { removeOldNotifications } from '../../src/data/notifications/cleanUp.ts';
import { KEPT_PER_PERSON } from '../../src/data/notifications/notices.ts';
import { deleteRecords } from '../../src/data/records/write.ts';
import { p, refusal, tables, where } from '../records/fixture.ts';
import { mention, people } from './people.ts';

const { projects } = tables;
type Site = ReturnType<typeof people>;
const read = (s: Site, request: Parameters<typeof markRead>[3], who = s.who.ben) => { s.w.clock.ms += 1000; return markRead(s.w.store, s.gateOf(who), who, request); };
const many = (s: Site, count: number): Id<'record'>[] => {
  const ids = s.w.create(projects, ...Array.from({ length: count }, (_, index) => ({ [p.name]: `N${index}` })));
  for (const on of ids) s.say(mention(s.who.ben), { on });
  return ids;
};

describe('the inbox', () => {
  it('is grouped by record, unread first, each with its newest entry first', () => {
    const s = people();
    s.say(`${mention(s.who.ben)} one`);
    const [two] = [s.say(`${mention(s.who.ben)} two`, { on: s.garden })];
    s.set({ [p.owner]: s.who.ben });
    const gone = s.inbox(s.who.ben).records.find(({ name }) => name === 'House')!;
    expect(read(s, { recordId: s.house, upTo: gone.entries[0]!.id })).toBe(1);
    const page = s.inbox(s.who.ben);
    expect(page.records.map(({ name, unread, total, muted, entries }) => [name, unread, total, muted, entries.map((entry) => [entry.reason, entry.read])])).toEqual([
      ['Garden', 1, 1, false, [['mention', false]]], ['House', 0, 2, false, [['assigned', true], ['mention', true]]]]);
    expect(page).toMatchObject({ unread: 1, next: null, upTo: gone.entries[0]!.id });
    expect(page.records[0]).toMatchObject({ baseName: 'Work', tableName: 'Table 0', entries: [{ by: { id: s.who.ada, name: 'Ada' }, field: null, comment: { id: two.id, replyTo: null, text: `${mention(s.who.ben)} two`, mentions: [{ id: s.who.ben, name: 'Ben' }] } }] });
  });
  it('shows names and texts as they are now, short', () => {
    const s = people();
    s.say(`${mention(s.who.ben)} ${'é'.repeat(INBOX_TEXT)}`);
    s.set({ [p.name]: 'Villa' });
    const [record] = s.inbox(s.who.ben).records;
    expect(record?.name).toBe('Villa');
    expect([...record?.entries[0]?.comment?.text ?? '']).toHaveLength(INBOX_TEXT + 1);
  });
  it('comes in pages without gaps, also while records are read and new things happen', () => {
    const s = people();
    const ids = many(s, INBOX_PAGE * 2 + 5);
    const first = s.inbox(s.who.ben);
    expect([first.records.length, first.unread]).toEqual([INBOX_PAGE, INBOX_PAGE * 2 + 5]);
    // What is on the next page is read, and something new comes.
    read(s, { ids: [s.inbox(s.who.ben, first.next!).records[3]!.entries[0]!.id] });
    s.say(mention(s.who.ben), { on: s.garden });
    const seen = first.records.map(({ recordId }) => recordId);
    let pages = 1;
    for (let next = first.next; next; pages += 1) { const page = s.inbox(s.who.ben, next); seen.push(...page.records.map(({ recordId }) => recordId)); next = page.next; }
    expect(pages).toBe(3);
    expect(new Set(seen)).toEqual(new Set(ids));
    expect(seen).toHaveLength(ids.length);
  });
  it('has at most so many entries per record, but counts all', () => {
    const s = people();
    for (let count = 0; count <= INBOX_ENTRIES; count += 1) s.say(mention(s.who.ben));
    const [record] = s.inbox(s.who.ben).records;
    expect([record?.entries.length, record?.total, record?.unread]).toEqual([INBOX_ENTRIES, INBOX_ENTRIES + 1, INBOX_ENTRIES + 1]);
  });
  it('does not take the entry of someone else as a place to go on from', () => {
    const s = people();
    s.say(`${mention(s.who.ben)} ${mention(s.who.cleo)}`);
    const { upTo } = s.inbox(s.who.cleo);
    expect(() => s.inbox(s.who.ben, `u.${upTo}.${upTo}`)).toThrow(refusal('invalidRequest', 'before') as Error);
    expect(() => read(s, { all: true, upTo: upTo!, alerts: [] })).toThrow(refusal('invalidRequest', 'upTo') as Error);
    expect(read(s, { ids: [upTo!] })).toBe(1);
    expect(s.unread(s.who.cleo)).toBe(1);
  });
});

describe('rights of the moment of reading', () => {
  const start = () => { const s = people(); s.say(`${mention(s.who.ben)} one`); s.set({ [p.owner]: s.who.ben }); s.say(mention(s.who.ben), { on: s.garden }); return s; };
  const seen = (s: Site) => [s.unread(s.who.ben), s.inbox(s.who.ben).unread, s.inbox(s.who.ben).records.map(({ name }) => name)];
  it('whoever loses a record, a table or a field no longer sees or counts its entries, and has them back afterwards', () => {
    const s = start();
    expect(seen(s)).toEqual([3, 3, ['Garden', 'House']]);
    s.rights.set(s.who.ben, { rows: { [projects]: [where(p.name, 'isNot', 'House')] } });
    expect(seen(s)).toEqual([1, 1, ['Garden']]);
    s.rights.set(s.who.ben, { permissions: { [projects]: [] } });
    expect(seen(s)).toEqual([0, 0, []]);
    s.rights.set(s.who.ben, { fields: { [p.owner]: 'hidden' } });
    expect(seen(s)).toEqual([2, 2, ['Garden', 'House']]);
    s.rights.set(s.who.ben, { fields: { [p.name]: 'hidden' } });
    expect(seen(s)).toEqual([3, 3, [null, null]]);
    s.rights.delete(s.who.ben);
    expect(seen(s)).toEqual([3, 3, ['Garden', 'House']]);
  });
  it('"read" marks nothing that the person was not shown', () => {
    const s = start();
    const { upTo } = s.inbox(s.who.ben);
    s.rights.set(s.who.ben, { rows: { [projects]: [where(p.name, 'isNot', 'House')] } });
    expect(read(s, { all: true, upTo: upTo!, alerts: [] })).toBe(0);
    s.rights.delete(s.who.ben);
    expect(seen(s)).toEqual([2, 2, ['House', 'Garden']]);
  });
  it('what is in the trash is left out', () => {
    const s = start();
    deleteRecords(s.w.store, s.w.all, { tableId: projects, ids: [s.house] });
    expect(seen(s)).toEqual([1, 1, ['Garden']]);
  });
  it('names in a text are only of people the reader may know', () => {
    const s = people();
    s.say(`${mention(s.who.ben)} ${mention(s.who.cleo)}`);
    s.rights.set(s.who.ben, { strangers: [s.who.cleo] });
    expect(s.inbox(s.who.ben).records[0]?.entries[0]?.comment?.mentions).toEqual([{ id: s.who.ben, name: 'Ben' }]);
  });
});

describe('marking as read', () => {
  it('"all" leaves what came after the list was loaded', () => {
    const s = people();
    s.say(mention(s.who.ben));
    const { upTo } = s.inbox(s.who.ben);
    s.say(`${mention(s.who.ben)} late`);
    expect(read(s, { recordId: s.house, upTo: upTo! })).toBe(1);
    expect(read(s, { all: true, upTo: upTo!, alerts: [] })).toBe(1);
    expect(s.inbox(s.who.ben).records[0]?.entries.map((entry) => entry.read)).toEqual([false, true]);
  });
  it('twice at the same time keeps the first time and the right number', () => {
    const s = people();
    const ids = [s.say(mention(s.who.ben)), s.say(mention(s.who.ben)), s.say(mention(s.who.ben))].map((_, index) => s.inbox(s.who.ben).records[0]!.entries[index]!.id);
    expect([read(s, { ids: ids.slice(0, 2) }), read(s, { ids: ids.slice(1) }), read(s, { ids })]).toEqual([1, 0, 0]);
    const times = s.stored().map((row) => String(row['read_at'])).reverse();
    expect(times[0]).toBe(times[1]);
    expect(times[2]! > times[1]!).toBe(true);
  });
});

it('old entries go after half a year, more than the newest ones and those of removed people at once', () => {
  const s = people();
  s.say(`${mention(s.who.ben)} ${mention(s.who.cleo)}`);
  const add = s.w.db.prepare("INSERT INTO notifications (id, user_id, base_id, table_id, record_id, reason, field_id, at) SELECT ?, user_id, base_id, table_id, record_id, 'assigned', ?, at FROM notifications WHERE user_id = ? LIMIT 1");
  for (let count = 0; count < KEPT_PER_PERSON; count += 1) add.run(`ntf${count}`, p.owner, s.who.ben);
  s.w.db.prepare("UPDATE users SET status = 'removed' WHERE id = ?").run(s.who.cleo);
  removeOldNotifications(s.w.db, s.w.clock.ms);
  expect(s.stored()).toHaveLength(KEPT_PER_PERSON);
  expect(s.stored()[0]).toMatchObject({ id: 'ntf0' });
  removeOldNotifications(s.w.db, s.w.clock.ms + 181 * 86_400_000);
  expect(s.stored()).toEqual([]);
});
