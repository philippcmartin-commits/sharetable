import { describe, expect, it } from 'vitest';
import { COMMENTS_PER_PAGE, MAX_REACTIONS, REACTION_NAMES, newId } from '@sharetable/shared';
import type { Actor, Id, Permission } from '@sharetable/shared';
import { forgetRemovedComments } from '../../src/data/comments/cleanUp.ts';
import { listComments } from '../../src/data/comments/read.ts';
import { createComment, removeComment, setReaction } from '../../src/data/comments/write.ts';
import type { Gate } from '../../src/data/gate.ts';
import { deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import { addAutomation, eventsAfter, gate, lastSeq, p, refusal, t, tables, users, where, world } from '../records/fixture.ts';
import type { Rights } from '../records/fixture.ts';

const { projects, tasks } = tables;
type CommentId = Id<'comment'>;
const may = (...permissions: Permission[]) => ({ [projects]: permissions, [tasks]: permissions });
const as = (userId: Id<'user'>, more: Rights = {}): Gate => gate({ userId, permissions: may('record.read', 'comment.create'), ...more });
const [ada, ben] = [as(users.ada), as(users.ben)];

function start() {
  const w = world();
  const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' });
  const at = { tableId: projects, recordId: house } as const;
  return {
    w, house, garden, at,
    say: (text: string, by = ada, replyTo: CommentId | null = null, place: { tableId: Id<'table'>; recordId: Id<'record'> } = at) => { w.clock.ms += 1000; return createComment(w.store, by, { ...place, text, replyTo }).id; },
    react: (commentId: CommentId, emoji: string, by = ada, on = true) => setReaction(w.store, by, { ...at, commentId, emoji, on }),
    remove: (commentId: CommentId, by = ada) => removeComment(w.store, by, { ...at, commentId }),
    list: (by = ada, before?: CommentId) => listComments(w.store, by, at, before),
    texts: (by = ada) => listComments(w.store, by, at).comments.map(({ text }) => text),
  };
}

describe('comments', () => {
  it('are listed newest first with names and no addresses', () => {
    const { say, list, react } = start();
    const first = say('<i>One</i>');
    const reply = say('Two', ben, first);
    react(first, '👍', ben);
    const plain = { editedAt: null, resolved: null, removedBy: null, broughtIn: null, mentions: [] };
    expect(list(ben)).toEqual({ next: null, openThreads: 1, comments: [
      { id: reply, replyTo: first, createdAt: '2026-12-25T10:00:02.000Z', text: 'Two', author: { id: users.ben, name: 'Ben' }, own: true, reactions: [], ...plain },
      { id: first, replyTo: null, createdAt: '2026-12-25T10:00:01.000Z', text: '<i>One</i>', author: { id: users.ada, name: 'Ada' }, own: false, reactions: [{ emoji: '👍', count: 1, own: true, users: [{ id: users.ben, name: 'Ben' }] }], ...plain },
    ] });
  });
  it('take one level of replies, within the record', () => {
    const { say, garden, remove } = start();
    const first = say('One');
    const reply = say('Two', ben, first);
    expect(() => say('Three', ada, reply)).toThrow(refusal('invalidRequest', 'replyTo') as Error);
    expect(() => say('Three', ada, first, { tableId: projects, recordId: garden })).toThrow(refusal('notFound', 'replyTo') as Error);
    expect(() => say('Three', ada, newId('comment'))).toThrow(refusal('notFound', 'replyTo') as Error);
    remove(first);
    expect(() => say('Three', ada, first)).toThrow(refusal('notFound', 'replyTo') as Error);
  });
  it('come in pages without gaps, also when several have the same time', () => {
    const { w, at, list } = start();
    const ids = Array.from({ length: COMMENTS_PER_PAGE * 2 + 1 }, (_, count) => createComment(w.store, ada, { ...at, text: String(count), replyTo: null }).id);
    const one = list();
    const two = list(ada, one.next ?? undefined);
    const three = list(ada, two.next ?? undefined);
    expect([one, two, three].map(({ comments, next }) => [comments.length, next !== null])).toEqual([[COMMENTS_PER_PAGE, true], [COMMENTS_PER_PAGE, true], [1, false]]);
    expect(new Set([one, two, three].flatMap(({ comments }) => comments.map(({ id }) => id)))).toEqual(new Set(ids));
  });
  it('of another record are no place to go on from', () => {
    const { w, say, garden, list } = start();
    const other = say('x', ada, null, { tableId: projects, recordId: garden });
    expect(() => list(ada, other)).toThrow(refusal('notFound', 'before') as Error);
    expect(w.commits.at(-1)?.events).toHaveLength(1);
  });
});

describe('who may what', () => {
  const outOfReach: [string, Rights][] = [
    ['hidden by a rule', { rows: { [projects]: [where(p.name, 'is', 'Garden')] } }], ['outside the page', { doors: { [projects]: where(p.name, 'is', 'Garden') } }], ['in a hidden table', { permissions: may() }],
  ];
  it.each(outOfReach)('a record %s has no comments to read, write or react to', (_, rights) => {
    const { say, react, remove, list } = start();
    const first = say('One');
    const gated = as(users.ada, rights);
    for (const work of [() => list(gated), () => say('x', gated), () => react(first, '👍', gated), () => remove(first, gated)]) expect(work).toThrow(refusal('notFound') as Error);
  });
  it('a record in the trash and one of another table answer the same', () => {
    const { w, say, react, remove, list, house } = start();
    const first = say('One');
    expect(() => listComments(w.store, ada, { tableId: tasks, recordId: house })).toThrow(refusal('notFound') as Error);
    expect(() => say('x', ada, null, { tableId: tasks, recordId: house })).toThrow(refusal('notFound') as Error);
    deleteRecords(w.store, w.all, { tableId: projects, ids: [house] });
    for (const work of [() => list(), () => say('x'), () => react(first, '👍'), () => remove(first)]) expect(work).toThrow(refusal('notFound') as Error);
  });
  it('reading takes no right to comment, writing does, and reading access writes nothing', () => {
    const { w, say, react, remove, texts } = start();
    const first = say('One');
    const before = [lastSeq(w.db), w.db.prepare('SELECT * FROM comments').all()];
    for (const gated of [as(users.ada, { permissions: may('record.read', 'record.update') }), as(users.ada, { readOnly: true })]) {
      expect(texts(gated)).toEqual(['One']);
      for (const work of [() => say('x', gated), () => react(first, '👍', gated), () => remove(first, gated)]) expect(work).toThrow(refusal('notAllowed') as Error);
    }
    expect([lastSeq(w.db), w.db.prepare('SELECT * FROM comments').all()]).toEqual(before);
    expect(w.db.prepare('SELECT * FROM reactions').all()).toEqual([]);
  });
  it('an automation does not comment in the name of whoever started it', () => {
    const { say } = start();
    expect(() => say('x', as(users.ada, { actor: { kind: 'automation' } as Actor }))).toThrow(refusal('notAllowed') as Error);
  });
  it('only the author removes a comment, and only through its record', () => {
    const { w, say, remove, texts, garden } = start();
    const first = say('One');
    expect(() => remove(first, ben)).toThrow(refusal('notAllowed') as Error);
    expect(() => removeComment(w.store, ada, { tableId: projects, recordId: garden, commentId: first })).toThrow(refusal('notFound', 'commentId') as Error);
    expect(() => setReaction(w.store, ada, { tableId: projects, recordId: garden, commentId: first, emoji: 'x', on: true })).toThrow(refusal('notFound', 'commentId') as Error);
    expect(texts()).toEqual(['One']);
    remove(first);
    expect(texts()).toEqual([]);
    expect(() => remove(first)).toThrow(refusal('notFound', 'commentId') as Error);
  });
});

describe('a removed comment', () => {
  it('stays without text as long as it has replies', () => {
    const { say, react, remove, list } = start();
    const first = say('Secret');
    const reply = say('Two', ben, first);
    react(first, '👍');
    remove(first);
    expect(list().comments[1]).toEqual({ id: first, replyTo: null, createdAt: '2026-12-25T10:00:01.000Z', text: null, author: null, own: false, reactions: [], editedAt: null, resolved: null, removedBy: null, broughtIn: null, mentions: [] });
    expect(() => react(first, '👍', ben)).toThrow(refusal('notFound') as Error);
    remove(reply, ben);
    expect(list().comments).toEqual([]);
  });
  it('is forgotten a day later', () => {
    const { w, say, remove, react, list } = start();
    const [first, alone] = [say('Secret'), say('Alone')];
    say('Two', ben, first);
    react(alone, '👍');
    remove(first); remove(alone);
    const stored = () => w.db.prepare('SELECT text FROM comments ORDER BY created_at').all().map((row) => row['text']);
    w.clock.ms += 86_400_000;
    forgetRemovedComments(w.db, w.clock.ms);
    expect(stored()).toEqual(['Secret', 'Alone', 'Two']);
    w.clock.ms += 1;
    forgetRemovedComments(w.db, w.clock.ms);
    expect(stored()).toEqual(['', 'Two']);
    expect(list().comments.map(({ text }) => text)).toEqual(['Two', null]);
  });
});

describe('reactions', () => {
  it('count people, name the first ones and can be taken back', () => {
    const { w, say, react } = start();
    const first = say('One');
    const add = w.db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, 'x', 'active', 't')");
    react(first, '🎉', ben);
    for (let count = 0; count < 12; count += 1) { const id = newId('user'); add.run(id, `${count}@example.com`, `P${count}`); w.clock.ms += 1; react(first, '👍', as(id)); }
    const { reactions } = react(first, '👍');
    expect(reactions.map(({ emoji, count, own, users: names }) => [emoji, count, own, names.length])).toEqual([['🎉', 1, false, 1], ['👍', 13, true, REACTION_NAMES]]);
    expect(reactions[1]?.users[0]?.name).toBe('P0');
    expect(react(first, '👍', ada, false).reactions[1]).toMatchObject({ count: 12, own: false });
    expect(react(first, '🎉', ada, false).reactions[0], 'not the one of someone else').toMatchObject({ count: 1 });
  });
  it('have a limited number of different emojis', () => {
    const { say, react } = start();
    const first = say('One');
    for (let count = 0; count < MAX_REACTIONS; count += 1) react(first, `e${count}`);
    expect(() => react(first, 'one more', ben)).toThrow(refusal('invalidValue') as Error);
    expect(react(first, 'e3', ben).reactions).toHaveLength(MAX_REACTIONS);
  });
});

describe('events', () => {
  it('tell of a new comment and a new reaction, with the whole record if an automation waits for them', () => {
    const { w, house } = start();
    for (const type of ['commentCreated', 'reactionAdded']) addAutomation(w.db, tasks, 'on', type);
    const [paint = 'recX'] = w.create(tasks, { [t.title]: 'Paint', [t.project]: [house] });
    const at = { tableId: tasks, recordId: paint };
    const [before, record, seen] = [lastSeq(w.db), w.get(tasks, paint), w.commits.length];
    w.clock.ms += 5000;
    const { id } = createComment(w.store, ben, { ...at, text: 'Secret', replyTo: null });
    const { id: reply } = createComment(w.store, ben, { ...at, text: 'Reply', replyTo: id });
    setReaction(w.store, ada, { ...at, commentId: reply, emoji: '✅', on: true });
    const events = eventsAfter(w.db, before);
    const full = { id: paint, revision: 1, changes: {}, names: { [house]: 'House' }, after: { [t.title]: 'Paint', [t.project]: [house], [t.label]: 'Paint @ House' } };
    expect(events).toMatchObject([
      { ...full, kind: 'commentCreated', subject: { commentId: id, isReply: false }, cause: { userId: users.ben } }, { ...full, kind: 'commentCreated', subject: { commentId: reply, isReply: true } },
      { ...full, kind: 'reactionAdded', subject: { commentId: reply, isReply: true, emoji: '✅' }, cause: { userId: users.ada } },
    ]);
    expect(JSON.stringify(events)).not.toContain('Secret');
    expect(w.commits.slice(seen).map(({ events: [event] }) => [event?.kind, event?.seq])).toEqual([['commentCreated', before + 1], ['commentCreated', before + 2], ['reactionAdded', before + 3]]);
    expect(w.get(tasks, paint)).toEqual(record);
    expect(w.db.prepare('SELECT revision, modified_at FROM records WHERE id = ?').get(paint)).toEqual({ revision: 1, modified_at: record?.modifiedAt });
  });
  it('are slim without an automation that waits for them, and there is none when nothing is new', () => {
    const { w, say, react, remove } = start();
    addAutomation(w.db, tasks);
    const first = say('One');
    expect(eventsAfter(w.db).at(-1)).toMatchObject({ kind: 'commentCreated', after: null, names: null });
    react(first, '👍');
    const before = lastSeq(w.db);
    react(first, '👍'); react(first, '👍', ada, false); react(first, '👍', ada, false); remove(first);
    expect(lastSeq(w.db)).toBe(before);
  });
  it('and comment go together: without the event there is no comment', () => {
    const { w, say, texts } = start();
    w.db.exec("CREATE TRIGGER broken BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'disk'); END");
    expect(() => say('One')).toThrow('disk');
    expect(texts()).toEqual([]);
  });
  it('a comment does not hide that the history before it is gone', () => {
    const { w, say, house } = start();
    w.update(projects, house, { [p.name]: 'Villa' });
    say('One');
    w.db.prepare("DELETE FROM events WHERE kind LIKE 'record%'").run();
    expect(() => updateRecords(w.store, w.all, { tableId: projects, records: [{ id: house, fields: { [p.name]: 'Hut' }, ifRevision: 1 }] })).toThrow(refusal('conflict') as Error);
  });
});
