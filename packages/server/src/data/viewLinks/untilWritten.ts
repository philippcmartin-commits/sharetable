import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';

const kept = new WeakMap<Database, { stamp: string; answers: Map<string, boolean> }>();
/** So many answers for one state of the database. */
const MOST = 2000;

/**
 * An answer that follows from the database alone, remembered until anything at all is written there, whatever and by whom. So a lost right counts at once,
 * and nobody has to list what an answer depends on. `total_changes` counts what this connection writes, `data_version` changes with the others.
 */
export function untilWritten(db: Database, key: string, work: () => boolean): boolean {
  // What a transaction wrote can be taken back, and that changes neither number.
  if (db.isTransaction) return work();
  const stamp = `${String(prepared(db, 'SELECT total_changes() AS n').get()?.['n'])} ${String(prepared(db, 'PRAGMA data_version').get()?.['data_version'])}`;
  let now = kept.get(db);
  if (now?.stamp !== stamp) { now = { stamp, answers: new Map() }; kept.set(db, now); }
  const known = now.answers.get(key);
  if (known !== undefined) return known;
  const answer = work();
  if (now.answers.size >= MOST) now.answers.clear();
  now.answers.set(key, answer);
  return answer;
}
