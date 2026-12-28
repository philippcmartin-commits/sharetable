import { createHash } from 'node:crypto';
import { constants } from 'node:sqlite';
import { inTransaction } from './open.ts';
import type { Database } from './open.ts';

/** `name` is remembered for good. `sql` may only make and change tables that begin with `own_`. */
export interface OwnStep { name: string; sql: string }

const isOwn = (name: string | null): boolean => name?.startsWith('own_') ?? false;
const isOwnIndex = (name: string | null): boolean => isOwn(name) || (name?.startsWith('sqlite_autoindex_own_') ?? false);

/**
 * Steps of whoever changed their copy, after those of the project (decision 023). They have names and a table of their own: with the next free number, a later
 * update would believe that its own step had run already. What the database has and this program doesn't know is left alone.
 */
export function runOwnSteps(db: Database, steps: readonly OwnStep[]): void {
  if (steps.length === 0) return;
  const names = new Set<string>();
  for (const { name } of steps) {
    if (!/^[A-Za-z][A-Za-z0-9-]{0,79}$/.test(name)) throw new Error(`“${name}” can't be the name of an own step. Use letters, digits and "-".`);
    if (names.has(name)) throw new Error(`Two own steps are called “${name}”`);
    names.add(name);
  }
  // Made here and not by a step of the project, so no number is needed, and a database without own steps has no trace of them.
  db.exec('CREATE TABLE IF NOT EXISTS ran_own_steps (name TEXT PRIMARY KEY, sql_hash TEXT NOT NULL, ran_at TEXT NOT NULL) STRICT');
  const ran = new Map(db.prepare('SELECT name, sql_hash FROM ran_own_steps').all().map((row) => [String(row['name']), String(row['sql_hash'])]));
  // Before anything runs, so that a mistake in one step leaves the others for later too.
  const changed = steps.find((step) => ran.has(step.name) && ran.get(step.name) !== hashOf(step));
  if (changed) throw new Error(`The own step “${changed.name}” was changed after it had run in this database. Put it back as it was, and make a new step for the change.`);
  const remember = db.prepare('INSERT INTO ran_own_steps (name, sql_hash, ran_at) VALUES (?, ?, ?)');
  // As for the steps of the project: rebuilding a table drops the old one, and what refers to it has to stay.
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    for (const step of steps) if (!ran.has(step.name)) inTransaction(db, () => { runGuarded(db, step); remember.run(step.name, hashOf(step), new Date().toISOString()); });
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
}
/** Spaces and line breaks don't count. */
const hashOf = ({ sql }: OwnStep): string => createHash('sha256').update(sql.replace(/\s+/g, ' ').trim()).digest('hex');

/** SQLite asks about everything a statement does before it does it. The new name of a table is the one thing it doesn't tell, so the whole description is compared as well. */
function runGuarded(db: Database, { name, sql }: OwnStep): void {
  const before = descriptionOfOthers(db);
  let refused = '';
  db.setAuthorizer((action, first, second, place) => {
    const problem = problemWith(action, first, second, place);
    refused ||= problem ?? '';
    return problem === null ? constants.SQLITE_OK : constants.SQLITE_DENY;
  });
  try { db.exec(sql); } catch (error) {
    throw new Error(`The own step “${name}” ${refused || `failed: ${error instanceof Error ? error.message : String(error)}`}`);
  } finally { db.setAuthorizer(null); }
  if (descriptionOfOthers(db) !== before) throw new Error(`The own step “${name}” changes something that doesn't begin with “own_”`);
  for (const row of db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table'").all().filter((one) => isOwn(String(one['name'])))) {
    const table = String(row['name']);
    if (/\bAUTOINCREMENT\b/i.test(String(row['sql']))) throw new Error(`The own step “${name}” uses AUTOINCREMENT in “${table}”. Its counter lies in a table that the project uses.`);
    const target = db.prepare('SELECT "table" AS target FROM pragma_foreign_key_list(?)').all(table).map((one) => String(one['target'])).find((one) => !isOwn(one));
    if (target !== undefined) throw new Error(`The own step “${name}” has a foreign key from “${table}” to “${target}”. Keep the ID without one: an update may rebuild that table.`);
  }
  if (db.prepare('PRAGMA foreign_key_check').all().length > 0) throw new Error(`The own step “${name}” leaves broken references`);
}
/** With the counters of the project's tables: renaming an own table touches the place where they are, so that alone is no reason to refuse. */
const descriptionOfOthers = (db: Database): string => JSON.stringify([db.prepare('SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name').all()
  .filter((row) => !(isOwn(String(row['tbl_name'])) && (row['type'] === 'index' ? isOwnIndex(String(row['name'])) : row['type'] === 'table'))), db.prepare('SELECT name, seq FROM sqlite_sequence ORDER BY name').all()]);

/** null: allowed. `first` and `second` are what SQLite says about an action, usually the thing and its table. */
function problemWith(action: number, first: string | null, second: string | null, place: string | null): string | null {
  const c = constants;
  switch (action) {
    case c.SQLITE_SELECT: case c.SQLITE_READ: case c.SQLITE_RECURSIVE: case c.SQLITE_REINDEX: return null;
    case c.SQLITE_FUNCTION: return second === 'load_extension' ? 'loads an extension' : null;
    case c.SQLITE_INSERT: case c.SQLITE_UPDATE: case c.SQLITE_DELETE:
      // Every change of a description passes here. Writing there directly needs a pragma, and those are refused.
      return isOwn(first) || first === 'sqlite_master' || (action === c.SQLITE_UPDATE && (first === 'sqlite_temp_master' || first === 'sqlite_sequence')) ? null : `changes “${first}”, and may only change tables that begin with “own_”`;
    case c.SQLITE_CREATE_TABLE: case c.SQLITE_DROP_TABLE: return isOwn(first) && place === 'main' ? null : `makes or drops “${first}”, and may only do that with tables that begin with “own_”`;
    case c.SQLITE_CREATE_INDEX: case c.SQLITE_DROP_INDEX: return isOwnIndex(first) && isOwn(second) ? null : `makes or drops the index “${first}” on “${second}”. Both have to begin with “own_”`;
    case c.SQLITE_ALTER_TABLE: return first === 'main' && isOwn(second) ? null : `changes “${second}”, and may only change tables that begin with “own_”`;
    // SQLite itself does this after a column was added.
    case c.SQLITE_PRAGMA: return first === 'quick_check' && isOwn(second) ? null : `uses PRAGMA ${first}`;
    case c.SQLITE_CREATE_TRIGGER: case c.SQLITE_CREATE_TEMP_TRIGGER: return 'makes a trigger. An update could trip over it';
    case c.SQLITE_CREATE_VIEW: case c.SQLITE_CREATE_TEMP_VIEW: return 'makes a view. An update could trip over it';
    case c.SQLITE_CREATE_VTABLE: return 'makes a virtual table. An update could trip over it';
    case c.SQLITE_TRANSACTION: case c.SQLITE_SAVEPOINT: return 'begins or ends a transaction. Each step has one already';
    default: return 'does something that own steps may not do';
  }
}
