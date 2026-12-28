import type { Id } from '@sharetable/shared';
import { alertsOf } from '../data/automations/alerts.ts';
import { daysInRules } from '../data/notifications/affected.ts';
import { countUnread } from '../data/notifications/inbox.ts';
import type { Gate } from '../data/gate.ts';
import { moment } from '../data/query/moment.ts';
import type { RecordStore } from '../data/records/store.ts';
import type { Connection } from './connection.ts';

export const inboxOf = (store: RecordStore, gate: Gate, userId: Id<'user'>): Connection['inbox'] =>
  ({ unread: countUnread(store, gate, userId), alerts: new Set(alertsOf(store, gate, userId).filter(({ unread }) => unread).map(({ runId }) => runId)) });

/** Counts anew. Says it only if it is another number than before or an automation failed once more, so a change of a hidden record that has old notifications stays silent. */
export function tellUnread(connection: Connection, store: RecordStore, gate: Gate): void {
  const [before, now] = [connection.inbox, inboxOf(store, gate, connection.userId)];
  const hasFailedAgain = [...now.alerts].some((runId) => !before.alerts.has(runId));
  if (now.unread === before.unread && !hasFailedAgain) return;
  connection.inbox = now;
  connection.send({ type: 'inbox', unread: now.unread, ...(hasFailedAgain ? { again: true as const } : {}), readAt: moment() });
}

/** Notices when "today" becomes another day in a rule. Then other records are in sight, and with them other notifications, without any commit. */
export class RuleDays {
  readonly #store: RecordStore;
  #last: string;
  constructor(store: RecordStore) { this.#store = store; this.#last = this.#read(); }
  /** Since the last question. */
  hasChanged(): boolean {
    const before = this.#last;
    this.#last = this.#read();
    return this.#last !== before;
  }
  #read(): string { return daysInRules(this.#store.db, this.#store.nowMs); }
}
