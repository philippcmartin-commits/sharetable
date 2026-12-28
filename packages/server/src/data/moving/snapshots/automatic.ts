import type { Id } from '@sharetable/shared';
import { dayOf } from '../../../time/zones.ts';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';
import { liveBases } from '../../structure/places.ts';
import type { Moving } from '../moving.ts';
import { removeOldMoves } from '../rows.ts';
import { beyond, lastAutomatic, lastState, withoutBase } from './rows.ts';
import { hasEvents, lastEvent, structureOf } from './state.ts';

const DAY = 86_400_000;
/** The hourly round never comes at exactly the same time, so a full day would make each one an hour later than the last. */
const NEARLY_A_DAY = DAY - 30 * 60_000;
/** How long a table stays when no snapshot can be taken of it. After that it goes without one: what is in the trash has to go some day. */
const LONGER_IN_TRASH = 7 * DAY;

/** Snapshots that nobody asks for. */
export class AutomaticSnapshots {
  readonly #db: Database;
  readonly #moving: Moving;
  readonly #clock: () => number;
  /** Bases nobody touched, and up to which event that is known. */ readonly #quiet = new Map<Id<'base'>, number>();
  constructor(db: Database, moving: Moving, clock: () => number) { this.#db = db; this.#moving = moving; this.#clock = clock; }

  /** One a day for each base that changed. `kept`: the setting. One that fails doesn't stop the others; the move says why. */
  async daily(kept: number): Promise<void> {
    if (kept === 0) return;
    for (const baseId of liveBases(this.#db)) {
      const last = lastAutomatic(this.#db, baseId);
      if (last !== null && this.#clock() - Date.parse(last) < NEARLY_A_DAY) continue;
      if (!await this.#hasChanged(baseId)) continue;
      await this.#take(baseId, 'daily');
    }
  }
  async #hasChanged(baseId: Id<'base'>): Promise<boolean> {
    const before = lastState(this.#db, baseId);
    if (!before) return true;
    const last = lastEvent(this.#db);
    if (structureOf(this.#db, baseId) !== before.structure || await hasEvents(this.#db, baseId, Math.max(before.eventsSeq, this.#quiet.get(baseId) ?? 0), last)) { this.#quiet.delete(baseId); return true; }
    this.#quiet.set(baseId, last);
    return false;
  }
  async #take(baseId: Id<'base'>, reason: 'daily' | 'purge', fromTrash: readonly Id<'table'>[] = []): Promise<boolean> {
    const zone = prepared(this.#db, 'SELECT time_zone FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId)?.['time_zone'];
    if (typeof zone !== 'string') return true;
    const { done } = this.#moving.snapshot({ baseId, name: dayOf(this.#clock(), zone), reason, userId: null, fromTrash });
    return await done === null;
  }

  /** Before tables are deleted for good. Returns those that have to stay a little longer, because no snapshot of them could be taken. */
  async beforePurge(kept: number, trashDays: number): Promise<Id<'table'>[]> {
    if (kept === 0) return [];
    const limit = this.#clock() - trashDays * DAY;
    const rows = prepared(this.#db, `SELECT t.id, t.base_id, t.deleted_at FROM tables t JOIN bases b ON b.id = t.base_id JOIN workspaces w ON w.id = b.workspace_id
      WHERE t.deleted_at < ? AND b.deleted_at IS NULL AND w.deleted_at IS NULL`).all(new Date(limit).toISOString());
    const waiting: Id<'table'>[] = [];
    for (const [baseId, tables] of Map.groupBy(rows, (row) => row['base_id'] as Id<'base'>)) {
      if (await this.#take(baseId, 'purge', tables.map((row) => row['id'] as Id<'table'>))) continue;
      waiting.push(...tables.filter((row) => Date.parse(String(row['deleted_at'])) >= limit - LONGER_IN_TRASH).map((row) => row['id'] as Id<'table'>));
    }
    return waiting;
  }
  /** The oldest automatic ones beyond the setting, and those of bases that were deleted for good. */
  async cleanUp(kept: number): Promise<void> {
    for (const id of [...beyond(this.#db, kept), ...withoutBase(this.#db)]) await this.#moving.dropSnapshot(id);
    removeOldMoves(this.#db, this.#clock());
  }
}
