import { AppError, MAX_COMMENT_VERSIONS, MAX_MENTIONS, MAX_REACTIONS, mentionsIn, newId, phrase } from '@sharetable/shared';
import type { Id, ReadComment, SavedComment } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { commentGoes, tellCommented } from '../notifications/commented.ts';
import { writeAttached } from '../records/attached.ts';
import { onceWithin } from '../records/idempotency.ts';
import { openRequest } from '../records/request.ts';
import type { RecordStore } from '../records/store.ts';
import { visibleRecord } from '../records/update.ts';
import { mayNameHere } from './mentions.ts';
import { readComments, unknownComment } from './read.ts';
import type { CommentsOf } from './read.ts';

type CommentId = Id<'comment'>;
/** What everything here needs: the right to comment, a record the person sees, and a person. */
function openComments(stage: Stage, gate: Gate, { tableId, recordId }: CommentsOf, permission: 'comment.create' | 'access.manage' = 'comment.create'): Id<'user'> {
  visibleRecord(openRequest(stage, gate, tableId, [permission]), recordId, ['recordId']);
  const { actor } = gate;
  if (actor.kind !== 'user' && actor.kind !== 'token') throw new AppError('notAllowed', 'Only people can comment');
  return actor.userId;
}
/** A removed comment counts as missing, also while it is still listed for its replies. */
function existing(stage: Stage, { recordId }: CommentsOf, id: CommentId, path: string): { authorId: Id<'user'>; isReply: boolean; text: string; writtenAt: string } {
  const row = prepared(stage.db, 'SELECT author_id, reply_to, text, created_at, edited_at FROM comments WHERE id = ? AND record_id = ? AND deleted_at IS NULL').get(id, recordId);
  if (!row) throw unknownComment(path);
  return { authorId: row['author_id'] as Id<'user'>, isReply: row['reply_to'] !== null, text: String(row['text']), writtenAt: String(row['edited_at'] ?? row['created_at']) };
}
const answer = (stage: Stage, gate: Gate, { recordId }: CommentsOf, id: CommentId): ReadComment => readComments(stage.db, { baseId: stage.schema.id, recordId }, [id], gate)[0] as ReadComment;
/** Each mention can make someone a notification and a mail. Whether these people exist is not said. */
function refuseTooManyMentions(text: string): void {
  if (mentionsIn(text).length > MAX_MENTIONS) throw new AppError('invalidValue', phrase('At most {most} people can be mentioned in one comment', { most: String(MAX_MENTIONS) }), { path: ['text'] });
}

/** `replyTo`: a comment of the same record that is no reply itself. `key`: the same one for a repeated try, so the comment isn't there twice. */
export function createComment(store: RecordStore, gate: Gate, input: CommentsOf & { text: string; replyTo: CommentId | null; key?: string | undefined }): SavedComment {
  const { tableId, recordId, text, replyTo, key } = input;
  return writeAttached(store, gate, tableId, (stage) => {
    const author = openComments(stage, gate, input);
    const { answer: made, repeated } = onceWithin(store, gate, { key, request: ['createComment', tableId, recordId, text, replyTo] }, () => {
      const answered = replyTo === null ? null : existing(stage, input, replyTo, 'replyTo');
      if (answered?.isReply) throw new AppError('invalidRequest', 'Reply to the first comment, not to a reply', { path: ['replyTo'] });
      refuseTooManyMentions(text);
      const id = newId('comment');
      prepared(stage.db, 'INSERT INTO comments (id, record_id, reply_to, author_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, recordId, replyTo, author, text, stage.now);
      stage.signals.push({ kind: 'commentCreated', tableId, recordId, subject: { commentId: id, isReply: replyTo !== null } });
      const notTold = tellCommented(stage, gate, store.gatesNow, { tableId, recordId, commentId: id, author, text, answers: answered?.authorId ?? null, textsBefore: null });
      return { id, notTold: notTold.map((person) => person.id) };
    });
    // Its author can have removed it between the two tries.
    if (repeated) existing(stage, input, made.id, 'commentId');
    return { ...answer(stage, gate, input, made.id), notTold: made.notTold.filter((id) => mayNameHere(stage.db, gate, { baseId: stage.schema.id, recordId }, id)).map((id) => ({ id, name: stage.context.user(id)?.name ?? '' })) };
  });
}

/** Only the author can. The text before is kept, for everyone who can read the comment. */
export function editComment(store: RecordStore, gate: Gate, input: CommentsOf & { commentId: CommentId; text: string }): SavedComment {
  const { tableId, recordId, commentId, text } = input;
  return writeAttached(store, gate, tableId, (stage) => {
    const author = openComments(stage, gate, input);
    const before = existing(stage, input, commentId, 'commentId');
    if (before.authorId !== author) throw new AppError('notAllowed', 'You can only change your own comments');
    refuseTooManyMentions(text);
    if (before.text !== text) {
      const versions = Number(prepared(stage.db, 'SELECT count(*) AS n FROM comment_versions WHERE comment_id = ?').get(commentId)?.['n']);
      if (versions >= MAX_COMMENT_VERSIONS) throw new AppError('conflict', 'This comment was changed too often. Write a new one');
      prepared(stage.db, 'INSERT INTO comment_versions (comment_id, number, text, written_at) VALUES (?, ?, ?, ?)').run(commentId, versions + 1, before.text, before.writtenAt);
      prepared(stage.db, 'UPDATE comments SET text = ?, edited_at = ? WHERE id = ?').run(text, stage.now, commentId);
      stage.withdrawn.push({ tableId, recordId });
    }
    const earlier = prepared(stage.db, 'SELECT text FROM comment_versions WHERE comment_id = ?').all(commentId).map((row) => String(row['text']));
    const notTold = tellCommented(stage, gate, store.gatesNow, { tableId, recordId, commentId, author, text, answers: null, textsBefore: [before.text, ...earlier] });
    return { ...answer(stage, gate, input, commentId), notTold };
  });
}

/** Whoever may comment can say that a thread is done, or that it isn't. Also when the first comment was removed and only its replies are left. */
export function resolveComment(store: RecordStore, gate: Gate, input: CommentsOf & { commentId: CommentId; resolved: boolean }): ReadComment {
  const { tableId, recordId, commentId, resolved } = input;
  return writeAttached(store, gate, tableId, (stage) => {
    const person = openComments(stage, gate, input);
    const row = prepared(stage.db, `SELECT reply_to, resolved_at FROM comments c WHERE id = ? AND record_id = ?
      AND (deleted_at IS NULL OR EXISTS (SELECT 1 FROM comments reply WHERE reply.reply_to = c.id AND reply.deleted_at IS NULL))`).get(commentId, recordId);
    if (!row) throw unknownComment('commentId');
    if (row['reply_to'] !== null) throw new AppError('invalidRequest', 'Only the first comment of a thread can be resolved', { path: ['commentId'] });
    // Who said it first stays.
    if ((row['resolved_at'] !== null) !== resolved) {
      prepared(stage.db, 'UPDATE comments SET resolved_at = ?, resolved_by = ? WHERE id = ?').run(resolved ? stage.now : null, resolved ? person : null, commentId);
      stage.withdrawn.push({ tableId, recordId });
    }
    return answer(stage, gate, input, commentId);
  });
}

/** Only the author can. */
export function removeComment(store: RecordStore, gate: Gate, input: CommentsOf & { commentId: CommentId }): void {
  writeAttached(store, gate, input.tableId, (stage) => {
    const person = openComments(stage, gate, input);
    if (existing(stage, input, input.commentId, 'commentId').authorId !== person) throw new AppError('notAllowed', 'You can only remove your own comments');
    remove(stage, input, null);
  });
}
/** For whoever manages access, for example when the author has left. The name of who did it stays in the place of the comment; for an own one there is nothing to say. */
export function removeCommentOfOther(store: RecordStore, gate: Gate, input: CommentsOf & { commentId: CommentId }, note: (details: { recordId: string; authorId: string }) => void): void {
  writeAttached(store, gate, input.tableId, (stage) => {
    const person = openComments(stage, gate, input, 'access.manage');
    const { authorId } = existing(stage, input, input.commentId, 'commentId');
    remove(stage, input, authorId === person ? null : person);
    note({ recordId: input.recordId, authorId });
  });
}
function remove(stage: Stage, { tableId, recordId, commentId }: CommentsOf & { commentId: CommentId }, by: Id<'user'> | null): void {
  commentGoes(stage, commentId);
  prepared(stage.db, 'UPDATE comments SET deleted_at = ?, removed_by = ? WHERE id = ?').run(stage.now, by, commentId);
  stage.withdrawn.push({ tableId, recordId });
}

/** Adding one that is there already, or taking away one that isn't, changes nothing and is no event. */
export function setReaction(store: RecordStore, gate: Gate, input: CommentsOf & { commentId: CommentId; emoji: string; on: boolean }): ReadComment {
  const { tableId, recordId, commentId, emoji, on } = input;
  return writeAttached(store, gate, tableId, (stage) => {
    const person = openComments(stage, gate, input);
    const { isReply } = existing(stage, input, commentId, 'commentId');
    if (!on) {
      const { changes } = prepared(stage.db, 'DELETE FROM reactions WHERE comment_id = ? AND user_id = ? AND emoji = ?').run(commentId, person, emoji);
      if (Number(changes) === 1) stage.withdrawn.push({ tableId, recordId });
      return answer(stage, gate, input, commentId);
    }
    const known = prepared(stage.db, 'SELECT DISTINCT emoji FROM reactions WHERE comment_id = ?').all(commentId).map((row) => row['emoji']);
    if (!known.includes(emoji) && known.length >= MAX_REACTIONS) throw new AppError('invalidValue', phrase('A comment takes at most {most} different reactions', { most: String(MAX_REACTIONS) }));
    const { changes } = prepared(stage.db, 'INSERT INTO reactions (comment_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(commentId, person, emoji, stage.now);
    if (Number(changes) === 1) stage.signals.push({ kind: 'reactionAdded', tableId, recordId, subject: { commentId, isReply, emoji } });
    return answer(stage, gate, input, commentId);
  });
}
