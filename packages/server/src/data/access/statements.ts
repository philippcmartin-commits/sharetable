import type { StatementSync } from 'node:sqlite';
import type { Database } from '../../db/open.ts';

type Value = string | number | null;
export type Row = Record<string, unknown>;

/** Runs constant SQL with bound values. Statements are prepared once per database. */
export interface Statements {
  all(sql: string, ...values: Value[]): Row[];
  one(sql: string, ...values: Value[]): Row | undefined;
  run(sql: string, ...values: Value[]): void;
}

export function createStatements(db: Database): Statements {
  const prepared = new Map<string, StatementSync>();
  const prepare = (sql: string): StatementSync => {
    const known = prepared.get(sql) ?? db.prepare(sql);
    prepared.set(sql, known);
    return known;
  };
  return {
    all: (sql, ...values) => prepare(sql).all(...values) as Row[],
    one: (sql, ...values) => prepare(sql).get(...values) as Row | undefined,
    run: (sql, ...values) => { prepare(sql).run(...values); },
  };
}
