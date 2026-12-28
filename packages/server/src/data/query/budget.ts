import { AppError } from '@sharetable/shared';
import type { Actor, Id, Settings } from '@sharetable/shared';
import type { Gate } from '../gate.ts';

export type ReadLimits = Pick<Settings, 'tokenRecordsPerHour' | 'sessionRecordsPerHour' | 'pageWithoutExport'>;
/** For the audit log. */
export interface LimitReached { actor: Actor; userId: Id<'user'>; tableId: Id<'table'>; limit: number }
interface Hour { start: number; used: number; reported: boolean }
const HOUR_MS = 60 * 60_000;

/**
 * Records in answers per person and hour, for people without the export permission on the table. All tokens of a person share one budget,
 * all sessions another, and by link each address has one for each link. Kept in memory, so a restart starts a new hour. This slows copying down, it does not prevent it.
 */
export class ReadBudget {
  readonly #limits: () => ReadLimits;
  readonly #clock: () => number;
  readonly #onFirstRefusal: (reached: LimitReached) => void;
  readonly #hours = new Map<string, Hour>();
  /** `limits` is asked each time, because these are settings. `onFirstRefusal`: once per person, kind of access and hour. */
  constructor(parts: { limits: () => ReadLimits; clock: () => number; onFirstRefusal: (reached: LimitReached) => void }) {
    this.#limits = parts.limits; this.#clock = parts.clock; this.#onFirstRefusal = parts.onFirstRefusal;
  }

  /** Ask before anything is read or saved. Refuses if an answer with this many records would go over the limit. Counts nothing. */
  mustAllow(gate: Gate, tableId: Id<'table'>, records: number): void { this.#check(gate, tableId, records); }
  /** Call it with the number of records right before they are sent. Counts them, or refuses and counts nothing. */
  take(gate: Gate, tableId: Id<'table'>, records: number): void {
    const hour = this.#check(gate, tableId, records);
    if (hour) hour.used += records;
  }
  pageSize(gate: Gate, tableId: Id<'table'>, withExport: number): number { return hasExport(gate, tableId) ? withExport : this.#limits().pageWithoutExport; }

  /** null: no limit applies. */
  #check(gate: Gate, tableId: Id<'table'>, records: number): Hour | null {
    const { actor } = gate;
    if ((actor.kind !== 'user' && actor.kind !== 'token' && actor.kind !== 'viewLink') || hasExport(gate, tableId)) return null;
    const limits = this.#limits();
    const limit = actor.kind === 'token' ? limits.tokenRecordsPerHour : limits.sessionRecordsPerHour;
    const hour = this.#hourOf(actor.kind === 'viewLink' ? `${actor.viewLinkId} ${actor.from}` : `${actor.kind} ${actor.userId}`);
    if (hour.used + records <= limit) return hour;
    if (!hour.reported && actor.kind !== 'viewLink') { hour.reported = true; this.#onFirstRefusal({ actor, userId: actor.userId, tableId, limit }); }
    throw new AppError('readLimitReached', 'You have read the most records allowed per hour. Try again later.', { retryAfter: Math.max(1, Math.ceil((hour.start + HOUR_MS - this.#clock()) / 1000)) });
  }
  #hourOf(key: string): Hour {
    const now = this.#clock();
    // A start in the future means the clock of the PC was changed.
    const isOver = ({ start }: Hour): boolean => now < start || now - start >= HOUR_MS;
    let hour = this.#hours.get(key);
    if (!hour || isOver(hour)) {
      if (this.#hours.size > 10_000) for (const [old, one] of this.#hours) if (isOver(one)) this.#hours.delete(old);
      this.#hours.set(key, hour = { start: now, used: 0, reported: false });
    }
    return hour;
  }
}
const hasExport = (gate: Gate, tableId: Id<'table'>): boolean => gate.table(tableId).permissions.has('export');
