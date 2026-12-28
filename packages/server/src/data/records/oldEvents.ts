import { setImmediate } from 'node:timers/promises';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { noteLostEvents } from '../syncs/looks.ts';

/** Rows per transaction. In between, others get their turn. */
const SLICE = 1000;

/** The hourly job for the setting `historyDays`. Events that automations have not read yet stay: those still have their `after`. */
export async function removeOldEvents(db: Database, nowMs: number, keepDays: number): Promise<number> {
  const limit = new Date(nowMs - keepDays * 86_400_000).toISOString();
  let removed = 0;
  noteLostEvents(db, limit);
  for (let slice = SLICE; slice === SLICE; await setImmediate()) {
    slice = Number(prepared(db, `DELETE FROM events WHERE seq IN (SELECT seq FROM events WHERE at < ? AND after IS NULL ORDER BY at LIMIT ${SLICE})`).run(limit).changes);
    removed += slice;
  }
  return removed;
}
