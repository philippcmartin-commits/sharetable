import { mentionsIn } from '@sharetable/shared';
import type { Id, NamedUser, NotificationReason } from '@sharetable/shared';
import { mayNameHere } from '../comments/mentions.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { chosenBy, effective, hears } from './levels.ts';
import { Audience, tell } from './tell.ts';
import type { GatesNow } from './tell.ts';

type UserId = Id<'user'>;
interface Commented {
  tableId: Id<'table'>; recordId: Id<'record'>; commentId: Id<'comment'>; author: UserId; text: string;
  /** Who wrote the comment this one answers. */ answers: UserId | null;
  /** All texts before an edit. Only people who are in none of them are told, so taking a mention out and in again tells nobody twice. null: a new comment. */ textsBefore: string[] | null;
}

/**
 * Tells the people a comment is for, each once with the strongest reason: mentioned, answered, or because they want to hear of comments here.
 * Gives back who is mentioned but can't see the record. They are not told; the writer gets their names, but only of people they could choose in this base anyway.
 */
export function tellCommented(stage: Stage, gate: Gate, gatesNow: GatesNow | undefined, comment: Commented): NamedUser[] {
  const record = stage.record(comment.tableId, comment.recordId);
  if (!gatesNow || !record) return [];
  const { db, schema: { id: baseId } } = stage;
  const isNew = comment.textsBefore === null;
  const audience = new Audience(stage, gatesNow);
  const reasons = new Map<UserId, Exclude<NotificationReason, 'assigned'>>();
  const notTold: NamedUser[] = [];
  const known = new Set((comment.textsBefore ?? []).flatMap(mentionsIn));
  for (const userId of mentionsIn(comment.text)) {
    if (userId === comment.author) continue;
    if (audience.sees(userId, record)) { if (!known.has(userId)) reasons.set(userId, 'mention'); }
    else {
      const person = mayNameHere(db, gate, { baseId, recordId: record.id }, userId) ? stage.context.user(userId) : null;
      if (person) notTold.push({ id: userId, name: person.name });
    }
  }
  const followers = new Set(isNew ? prepared(db, 'SELECT user_id FROM follows WHERE record_id = ?').all(record.id).map((row) => row['user_id'] as UserId) : []);
  if (isNew) {
    if (comment.answers && !reasons.has(comment.answers)) reasons.set(comment.answers, 'reply');
    const everything = prepared(db, "SELECT user_id FROM notification_levels WHERE base_id = ? AND record_id IS NULL AND level = 'all'").all(baseId).map((row) => row['user_id'] as UserId);
    for (const userId of [...followers, ...everything]) if (!reasons.has(userId)) reasons.set(userId, 'comment');
  }
  reasons.delete(comment.author);
  if (reasons.size === 0) return notTold;
  const chosen = chosenBy(db, baseId, reasons.keys(), [record.id]);
  for (const [userId, reason] of reasons) {
    if (!hears(effective(chosen(userId, record.id)), reason, followers.has(userId)) || !audience.sees(userId, record)) continue;
    // Mentioned by an edit after having heard of the comment before: one entry per comment, and the mention is the news.
    if (!isNew) prepared(db, 'DELETE FROM notifications WHERE comment_id = ? AND user_id = ?').run(comment.commentId, userId);
    tell(stage, gate.cause, { userId, record, reason, commentId: comment.commentId });
  }
  return notTold;
}

/** Before a comment goes: whoever has an unread entry about it has one less now. */
export function commentGoes(stage: Stage, commentId: Id<'comment'>): void {
  for (const row of prepared(stage.db, 'SELECT user_id FROM notifications WHERE comment_id = ? AND read_at IS NULL').all(commentId)) stage.told.add(row['user_id'] as UserId);
}
