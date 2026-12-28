import { describe, expect, it } from 'vitest';
import type { Actor, Id, NotificationLevel } from '@sharetable/shared';
import { createComment, editComment, removeComment } from '../../src/data/comments/write.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords } from '../../src/data/records/write.ts';
import { gate, p, tables, where } from '../records/fixture.ts';
import type { Rights } from '../records/fixture.ts';
import { mention, people } from './people.ts';

const { projects } = tables;
const [HIDDEN, NOTHING]: [Rights, Rights] = [{ rows: { [projects]: [where(p.name, 'isNot', 'House')] } }, { permissions: { [projects]: [] } }];

describe('levels', () => {
  /** What is written down in decision 013, apart from the code: does this level hear of it? */
  const table: Record<NotificationLevel, { personal: boolean; followed: boolean; other: boolean }> = {
    off: { personal: false, followed: false, other: false }, mentions: { personal: true, followed: false, other: false },
    following: { personal: true, followed: true, other: false }, all: { personal: true, followed: true, other: true },
  };
  const levels = [null, 'mentions', 'following', 'off'] as const;
  it('the most specific one counts, in every combination of the three places', () => {
    let combinations = 0;
    for (const general of levels) for (const base of [...levels, 'all'] as const) for (const record of levels) {
      const s = people();
      for (const [place, level] of [['general', general], ['base', base], ['record', record]] as const) if (level) s.level(s.who.ben, place, level);
      const expected = table[record ?? base ?? general ?? 'mentions'];
      const hears = (work: () => void) => { const before = s.unread(s.who.ben); work(); return s.unread(s.who.ben) > before; };
      const name = [general, base, record].join('/');
      expect(hears(() => s.say('nothing special')), `${name}, not followed`).toBe(expected.other);
      expect(hears(() => s.say(`${mention(s.who.ben)}?`)), `${name}, mentioned`).toBe(expected.personal);
      expect(hears(() => { const { id } = s.say('mine', { by: s.who.ben }); s.say('answer', { replyTo: id }); }), `${name}, answered`).toBe(expected.personal);
      expect(hears(() => { s.set({ [p.owner]: s.who.ben }); }), `${name}, assigned`).toBe(expected.personal);
      s.follow(s.who.ben);
      expect(hears(() => s.say('again')), `${name}, followed`).toBe(expected.followed);
      combinations += 1;
    }
    expect(combinations).toBe(80);
  });
  it('of one record or person say nothing about another', () => {
    const s = people();
    s.level(s.who.ben, 'record', 'off');
    s.say(`${mention(s.who.ben)} ${mention(s.who.cleo)}`);
    s.say(mention(s.who.ben), { on: s.garden });
    expect([s.unread(s.who.ben), s.unread(s.who.cleo)]).toEqual([1, 1]);
    expect(s.inbox(s.who.ben).records[0]?.name).toBe('Garden');
  });
});

describe('a comment', () => {
  it('tells each person once, with the strongest reason', () => {
    const s = people();
    s.follow(s.who.ben); s.follow(s.who.cleo);
    s.level(s.who.ben, 'base', 'all'); s.level(s.who.cleo, 'general', 'following');
    const { id } = s.say('One', { by: s.who.ben });
    s.say(`${mention(s.who.ben)} ${mention(s.who.ben)}`, { replyTo: id });
    s.say('Two', { replyTo: id });
    expect(s.reasons(s.who.ben)).toEqual(['reply', 'mention']);
    expect(s.reasons(s.who.cleo)).toEqual(['comment', 'comment', 'comment']);
  });
  it('never tells the person who wrote it', () => {
    const s = people();
    for (const userId of Object.values(s.who)) { s.follow(userId); s.level(userId, 'base', 'all'); }
    const { id, notTold } = s.say(`I am ${mention(s.who.ada)}`);
    s.say('to myself', { replyTo: id });
    s.set({ [p.owner]: s.who.ada, [p.team]: [s.who.ada] });
    expect(notTold).toEqual([]);
    expect([s.unread(s.who.ada), s.unread(s.who.ben)]).toEqual([0, 2]);
  });
  it('does not make anyone follow the record', () => {
    const s = people();
    s.level(s.who.ben, 'general', 'following');
    s.say('mine', { by: s.who.ben });
    s.say('other');
    expect(s.unread(s.who.ben)).toBe(0);
  });
  it('stores IDs, but no text, name or value', () => {
    const s = people();
    s.say(`${mention(s.who.ben)} Confidential`);
    s.set({ [p.owner]: s.who.ben, [p.budget]: 777 });
    expect(s.stored()).toHaveLength(2);
    expect(JSON.stringify(s.stored())).not.toMatch(/Confidential|House|Ada|Ben|777/);
  });
  it('that is not saved tells nobody', () => {
    const s = people();
    s.w.db.exec("CREATE TRIGGER broken BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    expect(() => s.say(mention(s.who.ben))).toThrow('disk full');
    expect(() => { s.set({ [p.owner]: s.who.ben }); }).toThrow('disk full');
    expect(s.stored()).toEqual([]);
  });
  it('that cannot store a notification is not saved either', () => {
    const s = people();
    s.w.db.exec("CREATE TRIGGER broken BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    expect(() => s.say(mention(s.who.ben))).toThrow('disk full');
    expect(s.w.db.prepare('SELECT * FROM comments').all()).toEqual([]);
  });
});

describe('a mention', () => {
  it('of someone who cannot see the record is saved, tells nobody, and the writer hears of it', () => {
    for (const rights of [HIDDEN, NOTHING]) {
      const s = people();
      s.rights.set(s.who.ben, rights);
      const text = `${mention(s.who.ben)} ${mention(s.who.cleo)}`;
      const answer = s.say(text);
      expect(answer).toMatchObject({ text, notTold: [{ id: s.who.ben, name: 'Ben' }] });
      expect(s.stored()).toHaveLength(1);
      // Not later either: it was never written down.
      s.rights.delete(s.who.ben);
      expect([s.unread(s.who.ben), s.unread(s.who.cleo)]).toEqual([0, 1]);
    }
  });
  it('of someone the writer may not know says nothing about them, neither that they exist nor that they were not told', () => {
    const s = people();
    s.rights.set(s.who.ben, HIDDEN);
    s.rights.set(s.who.ada, { strangers: [s.who.ben] });
    for (const id of [s.who.ben, 'usrAAAAAAAAAAAAAA' as Id<'user'>]) expect(s.say(mention(id))).toMatchObject({ mentions: [], notTold: [] });
    // Someone who does see it is told, and the writer gets no hint of that.
    s.rights.delete(s.who.ben);
    expect(s.say(mention(s.who.ben))).toMatchObject({ mentions: [], notTold: [] });
    expect(s.unread(s.who.ben)).toBe(1);
  });
  it('that comes in by an edit tells only the new people', () => {
    const s = people();
    const { id } = s.say(mention(s.who.ben));
    s.follow(s.who.cleo); s.level(s.who.cleo, 'base', 'all');
    const edit = (text: string) => editComment(s.w.store, s.gateOf(s.who.ada), { ...s.at(), commentId: id, text });
    edit(`${mention(s.who.ben)} better`);
    expect([s.unread(s.who.ben), s.unread(s.who.cleo)]).toEqual([1, 0]);
    edit(`${mention(s.who.ben)} ${mention(s.who.cleo)}`);
    expect([s.reasons(s.who.ben), s.reasons(s.who.cleo)]).toEqual([['mention'], ['mention']]);
    s.rights.set(s.who.cleo, HIDDEN);
    expect(edit(`${mention(s.who.cleo)}!`).notTold).toEqual([{ id: s.who.cleo, name: 'Cleo' }]);
  });
  it('that is taken out and put in again by edits tells nobody twice', () => {
    const s = people();
    const { id } = s.say(mention(s.who.ben));
    const edit = (text: string) => { s.w.clock.ms += 1000; editComment(s.w.store, s.gateOf(s.who.ada), { ...s.at(), commentId: id, text }); return s.w.commits.at(-1)?.told; };
    expect([edit('nobody'), edit(mention(s.who.ben)), edit('nobody again'), edit(`${mention(s.who.ben)}!`)].map((told) => [...told ?? []])).toEqual([[], [], [], []]);
  });
  it('disappears from the inbox with its comment', () => {
    const s = people();
    const { id } = s.say(mention(s.who.ben));
    removeComment(s.w.store, s.gateOf(s.who.ada), { ...s.at(), commentId: id });
    expect([s.unread(s.who.ben), s.inbox(s.who.ben).records]).toEqual([0, []]);
    expect([...s.w.commits.at(-1)?.told ?? []]).toEqual([s.who.ben]);
  });
});

describe('a field for people', () => {
  it('tells whoever is new in it, also in a new record, and nobody who was there before or leaves', () => {
    const s = people();
    s.set({ [p.team]: [s.who.ben] });
    s.set({ [p.team]: [s.who.ben, s.who.cleo] });
    s.set({ [p.team]: [s.who.cleo] });
    createRecords(s.w.store, s.gateOf(s.who.ada), { tableId: projects, records: [{ fields: { [p.name]: 'New', [p.owner]: s.who.cleo } }] });
    expect([s.reasons(s.who.ben), s.reasons(s.who.cleo)]).toEqual([['assigned'], ['assigned', 'assigned']]);
    expect(s.inbox(s.who.cleo).records.map(({ name, entries: [entry] }) => [name, entry?.field, entry?.by, entry?.comment])).toEqual([
      ['New', { id: p.owner, name: 'owner' }, { id: s.who.ada, name: 'Ada' }, null], ['House', { id: p.team, name: 'team' }, { id: s.who.ada, name: 'Ada' }, null]]);
  });
  it('coming back from the trash puts nobody in anew', () => {
    const s = people();
    s.set({ [p.owner]: s.who.ben });
    deleteRecords(s.w.store, s.w.all, { tableId: projects, ids: [s.house] });
    expect(s.unread(s.who.ben)).toBe(0);
    restoreRecords(s.w.store, s.w.all, { tableId: projects, ids: [s.house] });
    expect(s.unread(s.who.ben)).toBe(1);
  });
  it('stays silent with the option off', () => {
    const s = people(({ db }) => { db.prepare("UPDATE fields SET options = '{\"notify\":false}' WHERE id = ?").run(p.owner); });
    s.set({ [p.owner]: s.who.ben, [p.team]: [s.who.cleo] });
    expect([s.unread(s.who.ben), s.unread(s.who.cleo)]).toEqual([0, 1]);
  });
  it('tells nobody who cannot see the record as it is then, or the field', () => {
    const s = people();
    s.rights.set(s.who.ben, HIDDEN);
    s.rights.set(s.who.cleo, { fields: { [p.owner]: 'hidden' } });
    s.set({ [p.owner]: s.who.ben });
    s.set({ [p.owner]: s.who.cleo });
    expect(s.stored()).toEqual([]);
    // The change itself brings the record into sight.
    s.set({ [p.name]: 'Hut', [p.owner]: s.who.ben });
    expect(s.unread(s.who.ben)).toBe(1);
  });
  it('names no one if an automation did it, and does not tell the person who set it off', () => {
    const s = people();
    const by = (userId: Id<'user'>) => gate({ userId, actor: { kind: 'automation' } as Actor, cause: { userId, via: 'automation', automation: { automationId: 'wflX', runId: 'runX', depth: 1 } } });
    updateRecords(s.w.store, by(s.who.ada), { tableId: projects, records: [{ id: s.house, fields: { [p.team]: [s.who.ada, s.who.ben] } }] });
    expect([s.unread(s.who.ada), s.inbox(s.who.ben).records[0]?.entries[0]?.by]).toEqual([0, null]);
  });
  it('with 50 records in one request asks for the rights of a person once', () => {
    const s = people();
    const ids = s.w.create(projects, ...Array.from({ length: 50 }, (_, count) => ({ [p.name]: `N${count}` })));
    let looks = 0;
    const real = s.gateOf(s.who.ada);
    const { gateOf } = s;
    Object.defineProperty(s.w.store, 'gatesNow', { value: () => (id: Id<'user'>) => { looks += 1; return gateOf(id); } });
    updateRecords(s.w.store, real, { tableId: projects, records: ids.map((id) => ({ id, fields: { [p.team]: [s.who.ben, s.who.cleo] } })) });
    expect([looks, s.unread(s.who.ben), s.unread(s.who.cleo)]).toEqual([2, 50, 50]);
  });
});
it('without a way to look at other people nobody is told, and comments work', () => {
  const s = people();
  Object.defineProperty(s.w.store, 'gatesNow', { value: undefined });
  expect(createComment(s.w.store, s.gateOf(s.who.ada), { ...s.at(), text: mention(s.who.ben), replyTo: null }).notTold).toEqual([]);
  expect(s.stored()).toEqual([]);
});
