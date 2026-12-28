import { describe, expect, it } from 'vitest';
import { baseNotifications, changeNotificationSettings, notificationSettings, recordNotifications, setBaseLevel, setRecordNotifications } from '../../src/data/notifications/choices.ts';
import { nextAtHour } from '../../src/time/zones.ts';
import { baseId, gate, p, refusal, tables, where } from '../records/fixture.ts';
import { people } from './people.ts';

const iso = (text: string, zone: string, hour = 8) => new Date(nextAtHour(Date.parse(text), hour, zone)).toISOString();
describe('choices of a person', () => {
  it('begin with the defaults, and only what is sent changes', () => {
    const s = people();
    const { db, clock } = s.w;
    const settings = () => notificationSettings(db, s.who.ben, () => true);
    const change = (what: Parameters<typeof changeNotificationSettings>[2]) => { changeNotificationSettings(db, s.who.ben, what, { nowMs: clock.ms, serverZone: 'UTC' }); };
    expect(settings()).toEqual({ general: 'mentions', bases: [], email: 'off', timeZone: null, emailPossible: false });
    change({ email: 'daily' }); change({ general: 'following' }); change({ timeZone: 'Asia/Tokyo' });
    setBaseLevel(db, s.who.ben, baseId, 'all');
    expect(settings()).toEqual({ general: 'following', bases: [{ baseId, level: 'all' }], email: 'daily', timeZone: 'Asia/Tokyo', emailPossible: false });
    expect(db.prepare('SELECT next_daily_at FROM mail_choices').get()).toEqual({ next_daily_at: '2026-12-25T23:00:00.000Z' });
    expect(notificationSettings(db, s.who.ben, () => false).bases, 'a base out of reach').toEqual([]);
    expect(notificationSettings(db, s.who.cleo, () => true).general, 'of someone else').toBe('mentions');
  });
  it('of a base and a record can be taken back', () => {
    const s = people();
    const { db, store } = s.w;
    const ben = s.gateOf(s.who.ben);
    setBaseLevel(db, s.who.ben, baseId, 'off');
    expect(baseNotifications(db, s.who.ben, baseId)).toEqual({ level: 'off', effective: 'off' });
    expect(setRecordNotifications(store, ben, s.who.ben, s.at(), { following: true, level: 'following' })).toEqual({ following: true, level: 'following', effective: 'following' });
    expect(setRecordNotifications(store, ben, s.who.ben, s.at(), { level: null })).toEqual({ following: true, level: null, effective: 'off' });
    setBaseLevel(db, s.who.ben, baseId, null);
    expect(setRecordNotifications(store, ben, s.who.ben, s.at(), { following: false })).toEqual({ following: false, level: null, effective: 'mentions' });
  });
  it('about a record need sight of it and nothing more; viewing as someone else changes nothing', () => {
    const s = people();
    const at = s.at();
    const mute = (more: object) => () => setRecordNotifications(s.w.store, gate({ userId: s.who.ben, ...more }), s.who.ben, at, { level: 'off' });
    expect(mute({ rows: { [tables.projects]: [where(p.name, 'isNot', 'House')] } })).toThrow(refusal('notFound') as Error);
    expect(mute({ readOnly: true })).toThrow(refusal('notAllowed') as Error);
    expect(mute({ permissions: { [tables.projects]: ['record.read'] } })()).toMatchObject({ level: 'off' });
    expect(recordNotifications(s.w.store, gate({ userId: s.who.cleo }), s.who.cleo, at).level).toBeNull();
    s.level(s.who.ben, 'record', 'off');
    s.follow(s.who.ben); s.set({ [p.name]: 'x' });
    expect(s.inbox(s.who.ben).records).toEqual([]);
  });
});
describe('8 in the morning', () => {
  it('is the same hour on the clock before and after it is changed', () => {
    // Berlin goes to summer time on 28 March 2027 and back on 31 October.
    expect(iso('2027-03-27T07:00:00.000Z', 'Europe/Berlin')).toBe('2027-03-28T06:00:00.000Z');
    expect(iso('2027-03-28T06:00:00.000Z', 'Europe/Berlin')).toBe('2027-03-29T06:00:00.000Z');
    expect(iso('2027-10-30T06:00:00.000Z', 'Europe/Berlin')).toBe('2027-10-31T07:00:00.000Z');
  });
  it('is today if it is still to come, and moves on by a day at the hour itself', () => {
    expect(iso('2026-12-25T06:59:59.999Z', 'Europe/Berlin')).toBe('2026-12-25T07:00:00.000Z');
    expect(iso('2026-12-25T07:00:00.000Z', 'Europe/Berlin')).toBe('2026-12-26T07:00:00.000Z');
  });
  it('an hour that a clock change leaves out comes right after the gap', () => {
    expect(iso('2027-03-27T12:00:00.000Z', 'Europe/Berlin', 2)).toBe('2027-03-28T01:00:00.000Z');
  });
});
