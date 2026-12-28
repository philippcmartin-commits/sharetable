import type { Id, RecordEvent } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

/** An event the matcher has not read yet. It still has the whole record. */
export type WaitingEvent = RecordEvent & { after: NonNullable<RecordEvent['after']>; linkNames: NonNullable<RecordEvent['linkNames']> };

/** The base of the event that waits longest. null: nothing waits. */
export const waitingBase = (db: Database): Id<'base'> | null =>
  (prepared(db, 'SELECT base_id FROM events WHERE after IS NOT NULL ORDER BY seq LIMIT 1').get()?.['base_id'] ?? null) as Id<'base'> | null;

/** The oldest one of a base. Only one at a time: each can have a megabyte of text, and whoever reads them may have to stop after any of them. */
export function nextWaiting(db: Database, baseId: Id<'base'>): WaitingEvent | null {
  const row = prepared(db, 'SELECT * FROM events WHERE after IS NOT NULL AND base_id = ? ORDER BY seq LIMIT 1').get(baseId);
  if (!row) return null;
  const json = (column: string): unknown => JSON.parse(String(row[column]));
  return {
    seq: Number(row['seq']), at: String(row['at']), kind: row['kind'], baseId, tableId: row['table_id'], recordId: row['record_id'], revision: Number(row['revision']),
    changes: json('changes'), after: json('after'), linkNames: json('link_names') ?? {}, subject: json('subject'), cause: json('cause'),
  } as WaitingEvent;
}

/** Call it in the transaction that adds the runs. What only the time changed is no history, so nothing is left of it. */
export function eventIsRead(db: Database, { seq, cause }: WaitingEvent): void {
  prepared(db, cause.via === 'clock' ? 'DELETE FROM events WHERE seq = ?' : 'UPDATE events SET after = NULL, link_names = NULL WHERE seq = ?').run(seq);
}
/** Of a base in the trash: nothing starts there, also not after it comes back. */
export function dropWaiting(db: Database, baseId: Id<'base'>): void {
  prepared(db, "DELETE FROM events WHERE after IS NOT NULL AND base_id = ? AND json_extract(cause, '$.via') = 'clock'").run(baseId);
  prepared(db, 'UPDATE events SET after = NULL, link_names = NULL WHERE after IS NOT NULL AND base_id = ?').run(baseId);
}
