import type { Id, RecordEvent, Trigger, TriggerData } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { nameOf } from '../memory/names.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { loadTrashed } from '../memory/tables.ts';
import type { WaitingEvent } from './waiting.ts';

const MEANT = "(?2 = 'all' OR (reply_to IS NOT NULL) = (?2 = 'replies'))";

/** Who did it. Also someone who was removed in the meantime. null: nobody. */
export function actingUser(db: Database, id: Id<'user'> | null): NonNullable<TriggerData['actingUser']> | null {
  const row = id === null ? undefined : prepared(db, 'SELECT name, email FROM users WHERE id = ?').get(id);
  return row && id !== null ? { id, name: String(row['name']), email: String(row['email']) } : null;
}

/**
 * The comment an event is about, with the text it had then: the first one for a new comment, for a reaction the one people saw at that moment.
 * An imported comment has no author here: who wrote it is only what the file said, and nobody would see that in the next step.
 * undefined: the event is about something else, or the comment was removed for good.
 */
export function commentAt(db: Database, { kind, at, subject }: Pick<WaitingEvent, 'kind' | 'at' | 'subject'>): TriggerData['comment'] {
  const id = subject?.commentId;
  const row = id && prepared(db, 'SELECT author_id, brought_by, reply_to, text, coalesce(edited_at, created_at) AS written_at FROM comments WHERE id = ?').get(id);
  if (!id || !row) return undefined;
  const texts = [...prepared(db, 'SELECT text, written_at FROM comment_versions WHERE comment_id = ? ORDER BY number').all(id), row];
  const then = kind === 'commentCreated' ? texts[0] : texts.findLast((text) => String(text['written_at']) <= at);
  return { id, text: String((then ?? row)['text']), authorId: row['brought_by'] === null ? row['author_id'] as Id<'user'> : null, isReply: row['reply_to'] !== null };
}

type Talk = Extract<Trigger, { type: 'commentCreated' | 'reactionAdded' }>;
/** The newest comment or reaction of a record that this trigger would start with, for a test. null: there is none. */
export function newestOf(db: Database, recordId: Id<'record'>, trigger: Talk): RecordEvent['subject'] {
  const row = trigger.type === 'commentCreated'
    ? prepared(db, `SELECT id, reply_to, NULL AS emoji FROM comments WHERE record_id = ?1 AND deleted_at IS NULL AND ${MEANT} ORDER BY created_at DESC, id DESC LIMIT 1`).get(recordId, trigger.scope)
    : prepared(db, `SELECT c.id, c.reply_to, r.emoji FROM reactions r JOIN comments c ON c.id = r.comment_id WHERE c.record_id = ?1 AND c.deleted_at IS NULL AND ${MEANT} AND (?3 IS NULL OR r.emoji = ?3)
        ORDER BY r.created_at DESC, c.id DESC LIMIT 1`).get(recordId, trigger.scope, trigger.emoji);
  return row ? { commentId: row['id'] as Id<'comment'>, isReply: row['reply_to'] !== null, ...(row['emoji'] === null ? {} : { emoji: String(row['emoji']) }) } : null;
}

/** For a link that was taken away: the name of the record that was linked, also when it is in the trash by now. */
export function lastNameOf(stage: Reading, id: Id<'record'>): string {
  const tableId = prepared(stage.db, 'SELECT table_id FROM records WHERE id = ? AND deleted_at IS NOT NULL').get(id)?.['table_id'] as Id<'table'> | undefined;
  const table = tableId && stage.schema.tables.get(tableId);
  const record = table && loadTrashed(stage.db, table, id);
  return record ? nameOf(stage, record) : stage.context.linkName(id);
}
