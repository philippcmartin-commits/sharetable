import type { Cause, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { dayOf } from '../../time/zones.ts';
import { prepared } from '../memory/statements.ts';
import { inPieces } from './content.ts';

/** The longest span that is shown. */
export const MOST_DAYS = 30;
const DAY_MS = 86_400_000;
/** A person, or what changed something without one. */
export type Changer = Id<'user'> | Cause['via'];
interface Day { changes: number; comments: number; by: Map<Changer, number> }
export interface TableActivity { /** By day in the time zone of the base. */ days: Map<string, Day>; last: { at: string; by: Changer } | null }

/** Five minutes at once, because time zones differ by quarters of an hour. What an automation does counts for the automation, not for whoever started it. */
const EVENTS = `SELECT base_id, table_id, substr(at, 1, 15) || iif(substr(at, 16, 1) < '5', '0', '5') AS slot, kind = 'commentCreated' AS is_comment, max(at) AS at, count(*) AS total,
  CASE WHEN json_extract(cause, '$.automation') IS NULL THEN coalesce(json_extract(cause, '$.userId'), json_extract(cause, '$.via')) ELSE 'automation' END AS changer
  FROM events WHERE seq > ? AND seq <= ? AND kind IN ('recordCreated', 'recordUpdated', 'recordDeleted', 'recordRestored', 'commentCreated') AND json_extract(cause, '$.via') <> 'clock'
  GROUP BY table_id, slot, is_comment, changer`;

/**
 * How many records were changed on which day, by table. Events are only ever added at the end, so each is read once and then kept as a number:
 * the first count reads the last 30 days, every later one what came since. By table, because one in the trash can be closed to somebody who sees the rest of its base.
 */
export class Activity {
  readonly tables = new Map<Id<'table'>, TableActivity>();
  /** The last event that is counted. */ #read: number | null = null;
  #zones = new Map<string, string>();

  async readOn(db: Database, nowMs: number, going: () => void): Promise<void> {
    const zones = new Map(prepared(db, 'SELECT id, time_zone FROM bases').all().map((row) => [String(row['id']), String(row['time_zone'])]));
    // Other days for what is counted already.
    if ([...this.#zones].some(([id, zone]) => zones.has(id) && zones.get(id) !== zone)) { this.tables.clear(); this.#read = null; }
    this.#zones = zones;
    // Two more, so that the first day is whole in every time zone.
    const since = new Date(nowMs - (MOST_DAYS + 2) * DAY_MS).toISOString();
    for (const { days } of this.tables.values()) for (const day of days.keys()) if (day < since.slice(0, 10)) days.delete(day);
    const last = Number(prepared(db, 'SELECT max(seq) AS last FROM events').get()?.['last']);
    this.#read ??= Number(prepared(db, 'SELECT seq FROM events WHERE at >= ? ORDER BY at LIMIT 1').get(since)?.['seq'] ?? last + 1) - 1;
    const known = new Map<string, string>();
    const dayIn = (slot: string, zone: string): string => {
      const key = `${slot} ${zone}`;
      const day = known.get(key) ?? dayOf(Date.parse(`${slot}:00Z`), zone);
      known.set(key, day);
      return day;
    };
    await inPieces(going, last, (from, to) => {
      for (const row of prepared(db, EVENTS).all(from, to)) {
        const day = this.#day(row['table_id'] as Id<'table'>, dayIn(String(row['slot']), zones.get(String(row['base_id'])) ?? 'UTC'));
        const [total, by] = [Number(row['total']), String(row['changer']) as Changer];
        if (row['is_comment'] === 1) { day.comments += total; continue; }
        day.changes += total;
        day.by.set(by, (day.by.get(by) ?? 0) + total);
        const [table, at] = [this.tables.get(row['table_id'] as Id<'table'>), String(row['at'])];
        if (table && (!table.last || at >= table.last.at)) table.last = { at, by };
      }
      this.#read = to;
    }, this.#read);
  }
  #day(tableId: Id<'table'>, name: string): Day {
    let table = this.tables.get(tableId);
    if (!table) this.tables.set(tableId, table = { days: new Map(), last: null });
    let day = table.days.get(name);
    if (!day) table.days.set(name, day = { changes: 0, comments: 0, by: new Map() });
    return day;
  }
}
