import type { SQLOutputValue, StatementSync } from 'node:sqlite';
import type { Database } from '../../db/open.ts';

export type Row = Record<string, SQLOutputValue>;
const known = new WeakMap<Database, Map<string, StatementSync>>();

/** A statement, prepared once per database. `sql` is always a constant of the program; values are bound with "?". */
export function prepared(db: Database, sql: string): StatementSync {
  let statements = known.get(db);
  if (!statements) known.set(db, statements = new Map());
  let statement = statements.get(sql);
  if (!statement) statements.set(sql, statement = db.prepare(sql));
  return statement;
}
