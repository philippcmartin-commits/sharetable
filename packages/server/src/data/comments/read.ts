import { AppError, COMMENTS_PER_PAGE, REACTION_NAMES } from '@sharetable/shared';
import type { CommentPage, CommentVersions, Id, NamedUser, ReadComment, ReadReaction } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import { readAttached } from '../records/attached.ts';
import type { RecordStore } from '../records/store.ts';
import { namedBeside, namesFor } from './mentions.ts';
import type { Thread } from './mentions.ts';

export interface CommentsOf { tableId: Id<'table'>; recordId: Id<'record'> }
type UserId = Id<'user'>;

export const unknownComment = (path: string): AppError => new AppError('notFound', 'This comment does not exist', { path: [path] });

/** A page without comments shows its readers a record, but not what colleagues have written about it. A token can be made without them too. */
function needComments(gate: Gate, { tableId }: CommentsOf): void {
  if (gate.table(tableId).withoutComments) throw new AppError('notAllowed', 'There are no comments here');
}

/** Newest first, replies among them. `before` is the `next` of the page before. */
export function listComments(store: RecordStore, gate: Gate, place: CommentsOf, before?: Id<'comment'>): CommentPage {
  needComments(gate, place);
  return readAttached(store, gate, place, ({ db, schema }) => {
    if (before !== undefined && !prepared(db, 'SELECT 1 FROM comments WHERE id = ? AND record_id = ?').get(before, place.recordId)) throw unknownComment('before');
    // A removed comment is only listed while someone's reply hangs on it, or for good if somebody else removed it.
    const rows = prepared(db, `SELECT c.id FROM comments c
      WHERE c.record_id = ?1 AND (?2 IS NULL OR (c.created_at, c.id) < (SELECT created_at, id FROM comments WHERE id = ?2))
        AND (c.deleted_at IS NULL OR c.removed_by IS NOT NULL OR EXISTS (SELECT 1 FROM comments reply WHERE reply.reply_to = c.id AND reply.deleted_at IS NULL))
      ORDER BY c.created_at DESC, c.id DESC LIMIT ?3`).all(place.recordId, before ?? null, COMMENTS_PER_PAGE + 1).map((row) => row['id'] as Id<'comment'>);
    const comments = readComments(db, { baseId: schema.id, recordId: place.recordId }, rows.slice(0, COMMENTS_PER_PAGE), gate);
    return { comments, next: rows.length > COMMENTS_PER_PAGE ? comments.at(-1)?.id ?? null : null, openThreads: openThreads(db, place.recordId) };
  });
}

/** Not resolved, and with something left to read in them. */
const openThreads = (db: Database, recordId: Id<'record'>): number => Number(prepared(db, `SELECT count(*) AS n FROM comments c WHERE c.record_id = ? AND c.reply_to IS NULL AND c.resolved_at IS NULL
  AND (c.deleted_at IS NULL OR EXISTS (SELECT 1 FROM comments reply WHERE reply.reply_to = c.id AND reply.deleted_at IS NULL))`).get(recordId)?.['n']);

/** The earlier texts, for whoever can read the comment. A removed comment has none any more. */
export function commentVersions(store: RecordStore, gate: Gate, place: CommentsOf & { commentId: Id<'comment'> }): CommentVersions {
  needComments(gate, place);
  return readAttached(store, gate, place, ({ db, schema }) => {
    if (!prepared(db, 'SELECT 1 FROM comments WHERE id = ? AND record_id = ? AND deleted_at IS NULL').get(place.commentId, place.recordId)) throw unknownComment('commentId');
    const versions = prepared(db, 'SELECT text, written_at FROM comment_versions WHERE comment_id = ? ORDER BY number DESC').all(place.commentId).map((row) => ({ text: String(row['text']), writtenAt: String(row['written_at']) }));
    return { versions, mentions: namesFor(db, gate, { baseId: schema.id, recordId: place.recordId }, versions.map(({ text }) => text)) };
  });
}

/** In the order of `ids`. People have an ID and a name and nothing else. */
export function readComments(db: Database, thread: Thread, ids: readonly Id<'comment'>[], gate: Gate): ReadComment[] {
  const reader = gate.userId;
  const wanted = JSON.stringify(ids);
  const named = namedBeside(db, gate, thread);
  const reactions = new Map<string, ReadReaction[]>();
  for (const row of prepared(db, `SELECT * FROM (
      SELECT r.comment_id, r.emoji, r.user_id, u.name, count(*) OVER same AS total, max(r.user_id IS ?2) OVER same AS own, min(r.created_at) OVER same AS first,
        row_number() OVER (PARTITION BY r.comment_id, r.emoji ORDER BY r.created_at, r.user_id) AS place
      FROM reactions r JOIN users u ON u.id = r.user_id WHERE r.comment_id IN (SELECT value FROM json_each(?1))
      WINDOW same AS (PARTITION BY r.comment_id, r.emoji)
    ) WHERE place <= ?3 ORDER BY comment_id, first, emoji, place`).all(wanted, reader, REACTION_NAMES)) {
    const list = reactions.get(String(row['comment_id'])) ?? [];
    reactions.set(String(row['comment_id']), list);
    if (row['place'] === 1) list.push({ emoji: String(row['emoji']), count: Number(row['total']), own: row['own'] === 1, users: [] });
    const person = named({ id: row['user_id'] as UserId, name: String(row['name']) });
    if (person) list.at(-1)?.users.push(person);
  }
  return prepared(db, `SELECT c.id, c.reply_to, c.author_id, u.name, c.text, c.created_at, c.deleted_at, c.edited_at, c.resolved_at, c.resolved_by, s.name AS resolver, c.removed_by, m.name AS remover, c.brought_by, b.name AS bringer
    FROM json_each(?) wanted JOIN comments c ON c.id = wanted.value JOIN users u ON u.id = c.author_id LEFT JOIN users s ON s.id = c.resolved_by LEFT JOIN users m ON m.id = c.removed_by
      LEFT JOIN users b ON b.id = c.brought_by ORDER BY wanted.key`).all(wanted).map((row) => {
    const id = row['id'] as Id<'comment'>;
    const someone = (key: string, name: string): NamedUser | null => (row[key] === null ? null : { id: row[key] as UserId, name: String(row[name]) });
    const common = {
      id, replyTo: row['reply_to'] as Id<'comment'> | null, createdAt: String(row['created_at']),
      resolved: row['resolved_by'] === null ? null : { at: String(row['resolved_at']), by: named(someone('resolved_by', 'resolver')) }, removedBy: named(someone('removed_by', 'remover')),
      broughtIn: row['brought_by'] === null ? null : { by: named(someone('brought_by', 'bringer')) },
    };
    if (row['deleted_at'] !== null) return { ...common, text: null, author: null, own: false, reactions: [], editedAt: null, mentions: [] };
    const text = String(row['text']);
    return {
      ...common, text, author: { id: row['author_id'] as UserId, name: String(row['name']) }, own: row['author_id'] === reader, reactions: reactions.get(id) ?? [],
      editedAt: row['edited_at'] as string | null, mentions: namesFor(db, gate, thread, [text]),
    };
  });
}
