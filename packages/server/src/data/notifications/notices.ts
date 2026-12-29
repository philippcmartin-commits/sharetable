import type { Id, NamedUser, NotificationReason, StoredRecord } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import type { Linking } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { commentPages, Spots } from './spots.ts';
import type { Spot } from './spots.ts';

/** How many the inbox goes back. Older ones are removed within the hour. */
export const KEPT_PER_PERSON = 2000;

/** One stored notification: IDs, and the name of who did it. */
export interface Notice {
  seq: number; id: Id<'notification'>; baseId: Id<'base'>; tableId: Id<'table'>; recordId: Id<'record'>;
  reason: NotificationReason; at: string; isRead: boolean; by: NamedUser | null; /** Name of the link that somebody without an account used. */ link: string | null; commentId: Id<'comment'> | null; fieldId: Id<'field'> | null;
}
/** A base as one person sees it. */
export interface Place { stage: Linking; spots: Spots }

/** Opens the bases that `work` asks for, each once, and lets go of them afterwards. null: the base is in the trash. */
export function throughBases<T>(store: RecordStore, gate: Gate, work: (placeOf: (id: Id<'base'>) => Place | null) => T): T {
  const open = new Map<Id<'base'>, { place: Place; release: () => void } | null>();
  try {
    return work((id) => {
      let found = open.get(id);
      if (found === undefined) {
        const look = store.lookAtBase(id);
        open.set(id, found = look && { place: { stage: look.stage, spots: new Spots(look.stage, gate, commentPages(store.db, id)) }, release: look.release });
      }
      return found?.place ?? null;
    });
  } finally { for (const found of open.values()) found?.release(); }
}

const COLUMNS = `SELECT n.seq, n.id, n.base_id, n.table_id, n.record_id, n.reason, n.at, n.read_at, n.actor_id, a.name, v.name AS link, n.comment_id, n.field_id
  FROM notifications n LEFT JOIN users a ON a.id = n.actor_id LEFT JOIN view_links v ON v.id = n.view_link_id LEFT JOIN comments c ON c.id = n.comment_id WHERE n.user_id = ?1 AND c.deleted_at IS NULL`;
const SELECTIONS = {
  all: `${COLUMNS} AND ?2 IS NULL ORDER BY n.seq DESC LIMIT ${KEPT_PER_PERSON}`,
  unread: `${COLUMNS} AND ?2 IS NULL AND n.read_at IS NULL ORDER BY n.seq DESC LIMIT ${KEPT_PER_PERSON}`,
  inMail: `${COLUMNS} AND n.mail_id = ?2 AND n.read_at IS NULL ORDER BY n.seq DESC LIMIT ${KEPT_PER_PERSON}`,
} as const;

/**
 * The notifications of this person that they may see now, newest first. The record has to be there and visible to them as a row, in the base
 * or on a page with comments, the comment not removed, the field readable in the same place. Everything about notifications is read through this one function: list, number, marks and mails.
 */
export function visibleNotices(store: RecordStore, placeOf: (id: Id<'base'>) => Place | null, userId: Id<'user'>, which: keyof typeof SELECTIONS, mailId: Id<'mail'> | null = null): Notice[] {
  return prepared(store.db, SELECTIONS[which]).all(userId, mailId).map(noticeFrom).filter((notice) => {
    const place = placeOf(notice.baseId);
    return place !== null && (notice.fieldId === null || place.stage.schema.fields.has(notice.fieldId)) && spotOf(place, notice) !== null;
  });
}
export function spotOf(place: Place, notice: Pick<Notice, 'tableId' | 'recordId' | 'fieldId'>): Spot | null {
  const record = recordOf(place, notice);
  return record ? place.spots.find(record, notice.fieldId) : null;
}
export const recordOf = ({ stage }: Place, { tableId, recordId }: Pick<Notice, 'tableId' | 'recordId'>): StoredRecord | undefined => stage.record(tableId, recordId);

function noticeFrom(row: Row): Notice {
  return {
    seq: Number(row['seq']), id: row['id'] as Id<'notification'>, baseId: row['base_id'] as Id<'base'>, tableId: row['table_id'] as Id<'table'>, recordId: row['record_id'] as Id<'record'>,
    reason: row['reason'] as NotificationReason, at: String(row['at']), isRead: row['read_at'] !== null,
    by: row['actor_id'] === null ? null : { id: row['actor_id'] as Id<'user'>, name: String(row['name']) }, link: row['link'] as string | null,
    commentId: row['comment_id'] as Id<'comment'> | null, fieldId: row['field_id'] as Id<'field'> | null,
  };
}
