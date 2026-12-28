import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { Gate } from '../data/gate.ts';
import { ReadBudget } from '../data/query/budget.ts';
import type { ReadLimits } from '../data/query/budget.ts';

/** Above this the oldest are forgotten. They count again then, which is only a little stricter. */
const REMEMBERED = 20_000;

/**
 * Records in live messages, for people without the export permission. As large as the budget for reading but separate, so that the edits of
 * others never use up what someone wants to read. A revision counts once per person, in however many tabs it is shown.
 */
export class LiveBudget {
  readonly #budget: ReadBudget;
  readonly #sent = new Map<Id<'user'>, Map<string, number>>();
  /** Nobody did anything wrong by watching, so reaching the limit is not written to the audit log. */
  constructor(limits: () => ReadLimits, clock: () => number) { this.#budget = new ReadBudget({ limits, clock, onFirstRefusal: () => {} }); }

  /** false: too many for this hour. Then nothing is counted. */
  take(gate: Gate, userId: Id<'user'>, tableId: Id<'table'>, records: readonly { id: string; revision: number }[]): boolean {
    if (records.length === 0 || gate.table(tableId).permissions.has('export')) return true;
    const sent = this.#sent.get(userId) ?? new Map<string, number>();
    const fresh = records.filter(({ id, revision }) => sent.get(id) !== revision);
    try { this.#budget.take(gate, tableId, fresh.length); } catch (error) {
      if (error instanceof AppError && error.code === 'readLimitReached') return false;
      throw error;
    }
    this.#sent.set(userId, sent);
    for (const { id, revision } of fresh) { sent.delete(id); sent.set(id, revision); }
    for (const id of sent.keys()) { if (sent.size <= REMEMBERED) break; sent.delete(id); }
    return true;
  }
  /** Of people who have no connection any more. */
  forget(isGone: (userId: Id<'user'>) => boolean): void { for (const userId of this.#sent.keys()) if (isGone(userId)) this.#sent.delete(userId); }
}
