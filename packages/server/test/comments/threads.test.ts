import { describe, expect, it } from 'vitest';
import { MAX_COMMENT_VERSIONS, MAX_MENTIONS, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { forgetRemovedComments } from '../../src/data/comments/cleanUp.ts';
import { commentVersions, listComments } from '../../src/data/comments/read.ts';
import { editComment, removeComment, removeCommentOfOther, resolveComment } from '../../src/data/comments/write.ts';
import { p, refusal, tables, where } from '../records/fixture.ts';
import { mention, people } from '../notifications/people.ts';

const { projects } = tables;
type CommentId = Id<'comment'>;
const DAY = 86_400_000;

function start() {
  const s = people();
  const [ada, ben] = [() => s.gateOf(s.who.ada), () => s.gateOf(s.who.ben)];
  const at = (commentId: CommentId) => ({ ...s.at(), commentId });
  const tick = () => { s.w.clock.ms += 1000; };
  return {
    ...s, ada, ben,
    edit(commentId: CommentId, text: string, by = ada()) { tick(); return editComment(s.w.store, by, { ...at(commentId), text }); },
    resolve(commentId: CommentId, resolved = true, by = ben()) { tick(); return resolveComment(s.w.store, by, { ...at(commentId), resolved }); },
    remove: (commentId: CommentId, by = ada()) => { removeComment(s.w.store, by, at(commentId)); },
    removeOther(commentId: CommentId, by = ada()): object[] { const notes: object[] = []; removeCommentOfOther(s.w.store, by, at(commentId), (details) => notes.push(details)); return notes; },
    versions: (commentId: CommentId, by = ben()) => commentVersions(s.w.store, by, at(commentId)),
    list: (by = ben()) => listComments(s.w.store, by, s.at()),
    manager: () => s.rights.set(s.who.ada, { permissions: { [projects]: ['record.read', 'access.manage'] } }),
  };
}

describe('a thread', () => {
  it('can be resolved and opened again by whoever may comment, and stays where it is', () => {
    const s = start();
    const { id } = s.say('Done?');
    s.say('Other');
    expect(s.list().openThreads).toBe(2);
    expect(s.resolve(id).resolved).toEqual({ at: '2026-12-25T10:00:03.000Z', by: { id: s.who.ben, name: 'Ben' } });
    expect(s.resolve(id, true, s.ada()).resolved?.by?.name, 'who did it first stays').toBe('Ben');
    s.say('Late', { replyTo: id });
    expect(s.list()).toMatchObject({ openThreads: 1, comments: [{ text: 'Late' }, { text: 'Other' }, { id, resolved: { by: { name: 'Ben' } } }] });
    expect(s.resolve(id, false, s.ada()).resolved).toBeNull();
    expect(s.list().openThreads).toBe(2);
  });
  it('is resolved at its first comment only, also if only replies are left', () => {
    const s = start();
    const { id } = s.say('One');
    const reply = s.say('Two', { by: s.who.ben, replyTo: id });
    expect(() => s.resolve(reply.id)).toThrow(refusal('invalidRequest', 'commentId') as Error);
    s.remove(id);
    expect(s.list().openThreads).toBe(1);
    expect(s.resolve(id)).toMatchObject({ text: null, resolved: { by: { name: 'Ben' } } });
    s.remove(reply.id, s.ben());
    expect(() => s.resolve(id, false)).toThrow(refusal('notFound', 'commentId') as Error);
    expect(s.list().openThreads).toBe(0);
  });
  it('is not touched by someone who may only read, or does not see the record', () => {
    const s = start();
    const { id } = s.say('One');
    for (const [more, code] of [[{ permissions: { [projects]: ['record.read'] } }, 'notAllowed'], [{ readOnly: true }, 'notAllowed'], [{ rows: { [projects]: [where(p.name, 'is', 'x')] } }, 'notFound']] as const) {
      s.rights.set(s.who.ben, more as never);
      expect(() => s.resolve(id)).toThrow(refusal(code) as Error);
      expect(() => s.edit(id, 'x', s.ben())).toThrow(refusal(code) as Error);
    }
    expect(s.list(s.ada()).comments[0]).toMatchObject({ text: 'One', resolved: null });
  });
});

describe('an own comment', () => {
  it('can be changed; everyone who reads it sees that, and the texts before', () => {
    const s = start();
    const { id } = s.say(`One ${mention(s.who.cleo)}`);
    expect(s.versions(id)).toEqual({ versions: [], mentions: [] });
    expect(s.edit(id, 'Two')).toMatchObject({ text: 'Two', editedAt: '2026-12-25T10:00:02.000Z', createdAt: '2026-12-25T10:00:01.000Z', notTold: [] });
    s.edit(id, 'Three');
    s.edit(id, 'Three');
    s.rights.set(s.who.ben, { permissions: { [projects]: ['record.read'] } });
    expect(s.versions(id)).toEqual({ versions: [{ text: 'Two', writtenAt: '2026-12-25T10:00:02.000Z' }, { text: `One ${mention(s.who.cleo)}`, writtenAt: '2026-12-25T10:00:01.000Z' }], mentions: [{ id: s.who.cleo, name: 'Cleo' }] });
    expect(s.list().comments[0]).toMatchObject({ text: 'Three', editedAt: '2026-12-25T10:00:03.000Z' });
  });
  it('is changed by nobody else, not even with the right to manage access', () => {
    const s = start();
    const { id } = s.say('One');
    s.rights.set(s.who.ben, { permissions: { [projects]: ['record.read', 'comment.create', 'access.manage'] } });
    expect(() => s.edit(id, 'Two', s.ben())).toThrow(refusal('notAllowed') as Error);
    expect(s.versions(id).versions).toEqual([]);
  });
  it('has versions only for those who see its record, and only through it', () => {
    const s = start();
    const { id } = s.say('One');
    s.edit(id, 'Two');
    expect(() => commentVersions(s.w.store, s.ben(), { ...s.at(s.garden), commentId: id })).toThrow(refusal('notFound', 'commentId') as Error);
    s.rights.set(s.who.ben, { rows: { [projects]: [where(p.name, 'isNot', 'House')] } });
    expect(() => s.versions(id)).toThrow(refusal('notFound') as Error);
  });
  it('has limits for versions and mentions', () => {
    const s = start();
    const { id } = s.say('0');
    for (let count = 1; count <= MAX_COMMENT_VERSIONS; count += 1) s.edit(id, String(count));
    expect(() => s.edit(id, 'one more')).toThrow(refusal('conflict') as Error);
    const crowd = Array.from({ length: MAX_MENTIONS + 1 }, () => mention(newId('user')));
    expect(() => s.say(crowd.join(''))).toThrow(refusal('invalidValue', 'text') as Error);
    expect(s.say(crowd.slice(1).join('')).notTold).toEqual([]);
  });
  it('takes its texts along when it is removed', () => {
    const s = start();
    const { id } = s.say('Secret');
    s.edit(id, 'Better');
    s.say('Two', { by: s.who.ben, replyTo: id });
    s.remove(id);
    expect(() => s.versions(id)).toThrow(refusal('notFound', 'commentId') as Error);
    forgetRemovedComments(s.w.db, s.w.clock.ms + DAY + 1);
    expect(s.w.db.prepare('SELECT * FROM comment_versions').all()).toEqual([]);
    expect(s.w.db.prepare('SELECT text FROM comments ORDER BY created_at').all()).toEqual([{ text: '' }, { text: 'Two' }]);
  });
});

describe('the comment of someone else', () => {
  it('is removed by whoever manages access; their name stays, the text does not', () => {
    const s = start();
    const { id } = s.say('Rude', { by: s.who.ben });
    expect(() => s.removeOther(id)).toThrow(refusal('notAllowed') as Error);
    s.manager();
    expect(s.removeOther(id)).toEqual([{ recordId: s.house, authorId: s.who.ben }]);
    const left = { id, text: null, author: null, removedBy: { id: s.who.ada, name: 'Ada' }, own: false };
    expect(s.list()).toMatchObject({ openThreads: 0, comments: [left] });
    expect(() => s.removeOther(id)).toThrow(refusal('notFound', 'commentId') as Error);
    forgetRemovedComments(s.w.db, s.w.clock.ms + DAY + 1);
    expect(s.list().comments).toMatchObject([left]);
    expect(s.w.db.prepare('SELECT text FROM comments').all()).toEqual([{ text: '' }]);
  });
  it('an own one leaves no name', () => {
    const s = start();
    const { id } = s.say('Mine');
    s.manager();
    s.removeOther(id);
    expect(s.list().comments).toEqual([]);
  });
  it('needs sight of the record', () => {
    const s = start();
    const { id } = s.say('Rude', { by: s.who.ben });
    s.rights.set(s.who.ada, { permissions: { [projects]: ['record.read', 'access.manage'] }, rows: { [projects]: [where(p.name, 'isNot', 'House')] } });
    expect(() => s.removeOther(id)).toThrow(refusal('notFound') as Error);
  });
});
