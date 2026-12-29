import type { Id } from './ids.ts';
import type { StoredCell } from './cells.ts';

export type EventKind = 'recordCreated' | 'recordUpdated' | 'recordDeleted' | 'recordRestored'
  | 'buttonClicked' | 'commentCreated' | 'reactionAdded'
  /**
   * A linked record got a new name and nothing else changed here. Counts for conditions and views, not as "record updated".
   * If a formula changed because of it, the event is a normal recordUpdated.
   */ | 'linkedNameChanged';

/** Who or what caused a change. */
export interface Cause {
  userId: Id<'user'> | null;
  via: 'app' | 'api' | /** Through the API by a program with an AI. */ 'ai' | 'form' | /** By somebody without an account, with a link that may change (decision 034). */ 'link' | 'import' | 'automation' | 'system'
  /** Through a sync between two bases (decision 020). `userId` and `automation` stay those of the change it brings over. */ | 'sync'
  /** Recalculated only because time passed. Removed after matching, so it never becomes history. */ | 'clock';
  tokenId?: Id<'token'>;
  /** Only with "ai": what its owner calls the token. Kept here, because the token can be gone when somebody asks. */ tokenName?: string;
  /** Only with "sync". `passes`: how many syncs it has come through, this one included. Stops a circle of syncs. */ sync?: { syncId: Id<'sync'>; passes: number };
  /** Only with "link". Names the link, never a person. */ viewLinkId?: Id<'viewLink'>;
  /** It began with something that somebody without an account sent, and automations or syncs carried it on. Names nobody. */ byStranger?: true;
  /** Set when an automation made the change. `depth` counts the links of the chain and stops loops. */
  automation?: { automationId: Id<'automation'>; runId: Id<'run'>; depth: number };
}

/**
 * How one field changed. Links only say what came and went, because a record can have 10,000 of them and every new one is an event.
 * Both lists empty: only the order changed. Long results of formulas and lookups are not kept; the history says that they changed.
 */
export type CellChange = { from: StoredCell; to: StoredCell } | { added: Id<'record'>[]; removed: Id<'record'>[] } | { tooLong: true };

/**
 * One event per record and save, written in the same transaction as the change and the recalculation.
 * `after` is the complete record at that moment, because matching runs later, when the record may have changed again.
 * It is only stored when the table has an active automation, and emptied once the matcher has passed.
 */
export interface RecordEvent {
  /** 0: only told to those who are listening right now, not stored. */ seq: number; at: string; kind: EventKind;
  baseId: Id<'base'>; tableId: Id<'table'>; recordId: Id<'record'>;
  /** Of the record after the change. Answers "did this field change since revision 7". */ revision: number;
  changes: Record<Id<'field'>, CellChange>;
  after: Record<Id<'field'>, StoredCell> | null;
  /** Names of the linked records in `after`, for conditions such as "Client contains". */ linkNames: Record<Id<'record'>, string> | null;
  /** Form that created the record (kind stays recordCreated, so both triggers see it), comment for the comment events, the button's automation and place for buttonClicked. */
  subject: { formId?: string; formLinkId?: Id<'formLink'>; commentId?: Id<'comment'>; isReply?: boolean; emoji?: string; automationId?: Id<'automation'>; placeId?: Id<'field'> | Id<'page'> } | null;
  cause: Cause;
}
