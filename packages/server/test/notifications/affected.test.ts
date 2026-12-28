import { expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import type { Database } from '../../src/db/open.ts';
import { collectMails } from '../../src/data/mail/outbox.ts';
import { daysInRules, maybeOtherNumber } from '../../src/data/notifications/affected.ts';
import type { Commit } from '../../src/data/records/store.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { baseId, p, t, tables } from '../records/fixture.ts';
import { mention, people } from './people.ts';

const { tasks } = tables;
type Site = ReturnType<typeof people>;
const asked = (s: Site, commit: Commit | undefined): Id<'user'>[] => [...maybeOtherNumber(s.w.db, commit!, new Set([s.who.ben, s.who.ada]))];
const lastOf = (s: Site) => s.w.commits.at(-1);
/** How SQLite answers what `work` asks. */
function plansOf(db: Database, table: string, work: () => void): string[] {
  const asked = new Set<string>();
  const { prepare } = db;
  db.prepare = (sql: string) => { asked.add(sql); return prepare.call(db, sql); };
  try { work(); } finally { db.prepare = prepare; }
  return [...asked].filter((sql) => /^\s*SELECT/i.test(sql) && sql.includes(table)).flatMap((sql) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all().map((row) => String(row['detail']))).filter((line) => /\bn\b|notifications/.test(line));
}

it('a new view or a new option brings nothing into sight, so nobody is counted anew', () => {
  const s = people();
  s.say(mention(s.who.ben));
  s.w.store.viewsChanged(baseId);
  expect(asked(s, lastOf(s))).toEqual([]);
  updateRecords(s.w.store, s.w.all, { tableId: tables.projects, records: [{ id: s.garden, fields: { [p.status]: 'Brand new' } }], convertText: true });
  expect(lastOf(s)?.schemaChanged).toBe(true);
  expect(asked(s, lastOf(s))).toEqual([]);
});
it('another structure may bring something into sight, so everybody who is there and has something unread in the base is counted', () => {
  const s = people();
  s.say(mention(s.who.ben));
  const commit = { ...lastOf(s)!, told: new Set<Id<'user'>>(), changes: [], events: [], schemaChanged: true, rebuilt: true };
  expect(asked(s, commit)).toEqual([s.who.ben]);
  expect(asked(s, { ...commit, baseId: 'bseOther' as Id<'base'> })).toEqual([]);
});
it('a new name of a linked record counts for the records that show it', () => {
  const s = people();
  const [task = 'recX' as Id<'record'>] = s.w.create(tasks, { [t.title]: 'Paint', [t.mentions]: [s.house] });
  s.w.db.prepare("INSERT INTO notifications (id, user_id, base_id, table_id, record_id, reason, field_id, at) VALUES ('ntfX', ?, ?, ?, ?, 'assigned', ?, 't')").run(s.who.cleo, baseId, tasks, task, t.title);
  s.set({ [p.name]: 'Villa' });
  expect(asked(s, lastOf(s))).toEqual([s.who.cleo]);
});
it('old unread entries of everybody are not read one by one, neither for the number nor for mails', () => {
  const s = people();
  const commit = { ...s.w.commits.at(-1)!, told: new Set<Id<'user'>>(), rebuilt: true };
  expect(plansOf(s.w.db, 'notifications', () => { maybeOtherNumber(s.w.db, commit, new Set([s.who.ben])); })).toEqual([expect.stringContaining('USING INDEX notifications_user (user_id=?)')]);
  expect(s.w.db.prepare('EXPLAIN QUERY PLAN DELETE FROM notifications WHERE base_id = ?').get(baseId)?.['detail']).toContain('notifications_base (base_id=?)');
  expect(plansOf(s.w.db, 'notifications n', () => { collectMails(s.w.db, { nowMs: s.w.clock.ms, serverZone: 'UTC' }); })).toEqual([expect.stringMatching(/^SEARCH n USING (COVERING )?INDEX notifications_to_mail \(user_id=\? AND at>\?\)/)]);
});
it('the days of rules are those of their time zones; a zone that is not known has none', () => {
  const s = people();
  const rule = (timeZone: string) => { s.w.db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'user', ?, ?, ?)").run(timeZone, timeZone, tasks, JSON.stringify({ match: 'all', items: [{ match: 'any', items: [{ fieldId: p.created, operator: 'is', value: { mode: 'today', timeZone } }] }] })); };
  expect(daysInRules(s.w.db, Date.parse('2026-12-25T20:00:00Z'))).toBe('');
  for (const zone of ['UTC', 'Asia/Tokyo', 'Nowhere/Land']) rule(zone);
  expect(daysInRules(s.w.db, Date.parse('2026-12-25T20:00:00Z'))).toBe('2026-12-26,,2026-12-25');
});
