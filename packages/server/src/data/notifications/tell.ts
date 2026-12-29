import { newId } from '@toastable/shared';
import type { Cause, Id, NotificationReason, StoredRecord } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { commentPages, Spots } from './spots.ts';

type UserId = Id<'user'>;
/** The gate of somebody who is not here: what they would see now. Comes from the access service, which the data layer doesn't know. */
export type GateOf = (userId: UserId) => Gate;
/** The gates of one moment. They share what they read about rules and fields, so ask anew in every transaction. */
export type GatesNow = () => GateOf;

/** What other people see, inside a transaction with its changes. Each person is looked up once. */
export class Audience {
  readonly #stage: Stage;
  readonly #gateOf: GateOf;
  readonly #pages: ReturnType<typeof commentPages>;
  readonly #spots = new Map<UserId, Spots>();
  constructor(stage: Stage, gatesNow: GatesNow) { this.#stage = stage; this.#gateOf = gatesNow(); this.#pages = commentPages(stage.db, stage.schema.id); }

  /** The record as a row, in the base or on a page with comments, and, if one is named, this field of it there. Somebody without an active account sees nothing. */
  sees(userId: UserId, record: StoredRecord, fieldId?: Id<'field'>): boolean {
    // A mention can have any ID.
    if (!this.#stage.context.user(userId)) return false;
    let spots = this.#spots.get(userId);
    if (!spots) this.#spots.set(userId, spots = new Spots(this.#stage, this.#gateOf(userId), this.#pages));
    return spots.find(record, fieldId ?? null) !== null;
  }
}

type News = { userId: UserId; record: Pick<StoredRecord, 'id' | 'tableId'> } & ({ reason: Exclude<NotificationReason, 'assigned'>; commentId: Id<'comment'> } | { reason: 'assigned'; fieldId: Id<'field'> });

/** Writes one notification into the open transaction. IDs only; the caller has checked level and sight, and that nobody is told about what they did themselves. */
export function tell(stage: Stage, cause: Cause, news: News): void {
  const { userId, record, reason } = news;
  // Who set off an automation can be about a table this person doesn't see (as in the history of a record).
  const actor = cause.via === 'automation' ? null : cause.userId;
  prepared(stage.db, `INSERT INTO notifications (id, user_id, base_id, table_id, record_id, reason, actor_id, view_link_id, comment_id, field_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(newId('notification'), userId, stage.schema.id, record.tableId, record.id, reason, actor, cause.viewLinkId ?? null, 'commentId' in news ? news.commentId : null, 'fieldId' in news ? news.fieldId : null, stage.now);
  stage.told.add(userId);
}
