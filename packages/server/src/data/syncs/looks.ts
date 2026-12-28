import type { Cause, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import type { Side, Sync } from './rows.ts';

type RecordId = Id<'record'>;
/** A record that a sync has to look at, and what changed it. */
export interface Look { side: Side; id: RecordId; cause: Cause }

/** For what no event says: a value that changed with the time, a link whose other end is there from now on. */
export function askLooks(db: Database, syncId: Id<'sync'>, side: Side, ids: Iterable<RecordId>, cause: Cause): void {
  const text = JSON.stringify(cause);
  for (const id of ids) prepared(db, 'INSERT INTO sync_looks (sync_id, side, record_id, cause) VALUES (?, ?, ?, ?)').run(syncId, side, id, text);
}
/** Time alone writes no history that stays, so the syncs of these tables note it for themselves. Inside the transaction of the change. */
export function noteClock(db: Database, events: readonly { tableId: Id<'table'>; recordId: RecordId }[], cause: Cause): void {
  for (const [tableId, records] of Map.groupBy(events, (event) => event.tableId)) {
    // Results never go back, so only the source counts.
    for (const row of prepared(db, "SELECT id FROM syncs WHERE source_table_id = ? AND state = 'on'").all(tableId)) askLooks(db, row['id'] as Id<'sync'>, 'source', records.map(({ recordId }) => recordId), cause);
  }
}

interface Found { looks: Look[]; /** Read up to here. */ until: number }
export function waitingLooks(db: Database, syncId: Id<'sync'>, most: number): Found {
  const rows = prepared(db, 'SELECT seq, side, record_id, cause FROM sync_looks WHERE sync_id = ? ORDER BY seq LIMIT ?').all(syncId, most);
  return { looks: rows.map((row) => ({ side: row['side'] as Side, id: row['record_id'] as RecordId, cause: JSON.parse(String(row['cause'])) as Cause })), until: Number(rows.at(-1)?.['seq'] ?? 0) };
}
export const newestLook = (db: Database): number => Number(prepared(db, 'SELECT coalesce(max(seq), 0) AS seq FROM sync_looks').get()?.['seq']);
export const forgetLooks = (db: Database, syncId: Id<'sync'>, until: number): void => { prepared(db, 'DELETE FROM sync_looks WHERE sync_id = ? AND seq <= ?').run(syncId, until); };

/** Events with these kinds change no value. */
const ONLY_SIGNALS = "('buttonClicked', 'commentCreated', 'reactionAdded')";
type Read = Pick<Sync, 'id' | 'source' | 'copy' | 'seenSeq' | 'countsFrom'>;
/** Up to `countsFrom` it doesn't matter any more through how many syncs a change came: somebody let the sync go on since. */
function causeIn(row: Row, { countsFrom }: Pick<Read, 'countsFrom'>): Cause {
  const cause = JSON.parse(String(row['cause'])) as Cause;
  return cause.sync && Number(row['seq']) <= countsFrom ? { ...cause, sync: { ...cause.sync, passes: 0 } } : cause;
}
const lookFrom = (row: Row, sync: Read): Look[] => {
  const side = row['table_id'] === sync.source.tableId ? 'source' : row['table_id'] === sync.copy.tableId ? 'copy' : null;
  return side ? [{ side, id: row['record_id'] as RecordId, cause: causeIn(row, sync) }] : [];
};
/** Where the next `most` events after `from` end, whatever table they belong to. null: there are none. */
export function nextEvents(db: Database, from: number, most: number): { until: number; isAll: boolean } | null {
  const row = prepared(db, 'SELECT max(seq) AS seq, count(*) AS count FROM (SELECT seq FROM events WHERE seq > ? ORDER BY seq LIMIT ?)').get(from, most);
  return row && row['seq'] !== null ? { until: Number(row['seq']), isAll: Number(row['count']) < most } : null;
}
interface TableEvent { tableId: Id<'table'>; id: RecordId; cause: Cause }
export function eventsIn(db: Database, sync: Read, tables: readonly Id<'table'>[], from: number, until: number): TableEvent[] {
  return prepared(db, `SELECT seq, table_id, record_id, cause FROM events WHERE seq > ? AND seq <= ? AND table_id IN (SELECT value FROM json_each(?)) AND kind NOT IN ${ONLY_SIGNALS} ORDER BY seq`)
    .all(from, until, JSON.stringify(tables)).map((row) => ({ tableId: row['table_id'] as Id<'table'>, id: row['record_id'] as RecordId, cause: causeIn(row, sync) }));
}
/** What the history says about both tables after `from`. `most`: events looked at. null: there are none. */
export function eventsAfter(db: Database, sync: Read, from: number, most: number): Found | null {
  const next = nextEvents(db, from, most);
  if (!next) return null;
  const events = eventsIn(db, sync, [sync.source.tableId, sync.copy.tableId], from, next.until);
  return { looks: events.map(({ tableId, id, cause }) => ({ side: tableId === sync.source.tableId ? 'source' : 'copy', id, cause })), until: next.until };
}
/** What nobody has dealt with yet about these records. A comparison finds what differs, and this says how it came about. */
export function unreadAbout(db: Database, sync: Read, ids: readonly RecordId[]): Look[] {
  const asked = JSON.stringify(ids);
  const waiting = prepared(db, 'SELECT side, record_id, cause FROM sync_looks WHERE sync_id = ? AND record_id IN (SELECT value FROM json_each(?)) ORDER BY seq').all(sync.id, asked);
  const events = prepared(db, `SELECT seq, table_id, record_id, cause FROM events INDEXED BY events_record
    WHERE record_id IN (SELECT value FROM json_each(?)) AND seq > ? AND kind NOT IN ${ONLY_SIGNALS} ORDER BY seq`).all(asked, sync.seenSeq);
  return [...waiting.map((row): Look => ({ side: row['side'] as Side, id: row['record_id'] as RecordId, cause: JSON.parse(String(row['cause'])) as Cause })), ...events.flatMap((row) => lookFrom(row, sync))];
}

/** Tables whose cells changed without events, for example because a field got another type. Inside the transaction that did it. */
export function noteStructure(db: Database, tables: readonly Id<'table'>[]): void {
  if (tables.length === 0) return;
  prepared(db, `UPDATE syncs SET compare_all = compare_all + 1 WHERE source_table_id IN (SELECT value FROM json_each(?1)) OR table_id IN (SELECT value FROM json_each(?1))
    OR id IN (SELECT sync_id FROM sync_names WHERE table_id IN (SELECT value FROM json_each(?1)))`).run(JSON.stringify(tables));
}
/** Before old events are deleted: whoever hasn't read them has to compare everything. */
export function noteLostEvents(db: Database, before: string): void {
  prepared(db, `UPDATE syncs SET compare_all = compare_all + 1 WHERE compare_all = 0
    AND min(seen_seq, CASE WHEN id IN (SELECT sync_id FROM sync_names) THEN names_seq ELSE seen_seq END) < (SELECT max(seq) FROM events WHERE at < ?)`).run(before);
}
/** After a copy of the whole installation was restored. */
export const compareEverything = (db: Database): void => { db.exec('UPDATE syncs SET compare_all = compare_all + 1; DELETE FROM sync_looks; DELETE FROM sync_names_again'); };
