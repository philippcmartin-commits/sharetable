import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { migrations } from '../../src/db/migrations/index.ts';
import { migrate, openDatabase } from '../../src/db/open.ts';
import type { Database } from '../../src/db/open.ts';
import { ownSteps } from '../../src/db/ownSteps/index.ts';
import { runOwnSteps } from '../../src/db/runOwnSteps.ts';
import type { OwnStep } from '../../src/db/runOwnSteps.ts';
import { dataFolder } from '../app/client.ts';

const open: Database[] = [];
afterAll(() => { for (const db of open) if (db.isOpen) db.close(); });
const database = (file = ':memory:'): Database => { const db = openDatabase(file); open.push(db); return db; };
const ORDERS: OwnStep = { name: 'orders', sql: "CREATE TABLE own_orders (id TEXT PRIMARY KEY, record_id TEXT NOT NULL, note TEXT NOT NULL DEFAULT '') STRICT; CREATE INDEX own_orders_by_record ON own_orders (record_id);" };
const all = (db: Database, sql: string): unknown[] => db.prepare(sql).all().map((row) => ({ ...row }));
const ran = (db: Database) => all(db, 'SELECT name FROM ran_own_steps ORDER BY rowid').map((row) => (row as { name: string }).name);
const structure = (db: Database) => JSON.stringify(all(db, "SELECT type, name, sql FROM sqlite_schema WHERE name <> 'ran_own_steps' AND name NOT LIKE '%_ran_own_steps_%' ORDER BY type, name"));

describe('own steps', () => {
  it('run once each, in the order of the list, and are remembered by name', () => {
    const db = database();
    const steps = [ORDERS, { name: 'Add-price', sql: 'ALTER TABLE own_orders ADD COLUMN price REAL;' }];
    runOwnSteps(db, steps);
    db.exec("INSERT INTO own_orders (id, record_id, price) VALUES ('o1', 'recInvented', 2.5)");
    runOwnSteps(db, steps);
    // Spaces are no change.
    runOwnSteps(db, [{ ...ORDERS, sql: ORDERS.sql.replaceAll('; ', ';\n  ') }, ...steps.slice(1), { name: 'a-later-one', sql: "UPDATE own_orders SET note = 'seen';" }]);
    expect(ran(db)).toEqual(['orders', 'Add-price', 'a-later-one']);
    expect(all(db, 'SELECT * FROM own_orders')).toEqual([{ id: 'o1', record_id: 'recInvented', note: 'seen', price: 2.5 }]);
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    // The number belongs to the project alone.
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: migrations.at(-1)?.version });
  });

  it('may read the tables of the project, rebuild and drop their own, and refer to each other', () => {
    const db = database();
    db.exec("INSERT INTO workspaces (id, name, position, created_at) VALUES ('wsp1', 'Invented', 1, 't')");
    runOwnSteps(db, [ORDERS,
      { name: 'fill', sql: "INSERT INTO own_orders (id, record_id) SELECT 'from-' || id, lower(name) FROM workspaces;" },
      { name: 'lines', sql: 'CREATE TABLE own_lines (order_id TEXT NOT NULL REFERENCES own_orders(id) ON DELETE CASCADE, amount INTEGER NOT NULL) STRICT; INSERT INTO own_lines SELECT id, 3 FROM own_orders;' },
      { name: 'rebuild', sql: 'CREATE TABLE own_new (id TEXT PRIMARY KEY, record_id TEXT) STRICT; INSERT INTO own_new SELECT id, record_id FROM own_orders; DROP TABLE own_orders; ALTER TABLE own_new RENAME TO own_orders;' },
      { name: 'rename-column', sql: 'ALTER TABLE own_lines RENAME COLUMN amount TO pieces;' }]);
    expect(all(db, 'SELECT * FROM own_orders')).toEqual([{ id: 'from-wsp1', record_id: 'invented' }]);
    expect(all(db, 'SELECT * FROM own_lines')).toEqual([{ order_id: 'from-wsp1', pieces: 3 }]);
  });

  it.each<[string, string, RegExp]>([
    ['a table without own_', 'CREATE TABLE orders (id TEXT);', /makes or drops “orders”/],
    ['own_ in other letters', 'CREATE TABLE OWN_orders (id TEXT);', /makes or drops “OWN_orders”/],
    ['a table made from a question', 'CREATE TABLE copied AS SELECT id FROM users;', /makes or drops “copied”/],
    ['dropping a table of the project', 'DROP TABLE comments;', /comments/],
    ['a column in a table of the project', 'ALTER TABLE records ADD COLUMN mine TEXT;', /changes “records”/],
    ['renaming a table of the project', 'ALTER TABLE records RENAME TO own_records;', /changes “records”/],
    ['renaming an own table away', 'CREATE TABLE own_a (id TEXT); ALTER TABLE own_a RENAME TO mine;', /doesn't begin with “own_”/],
    ['writing into a table of the project', "INSERT INTO settings (key, value) VALUES ('a', '1');", /changes “settings”/],
    ['changing rows of the project', "UPDATE users SET status = 'removed';", /changes “users”/],
    ['deleting rows of the project', 'DELETE FROM settings;', /changes “settings”/],
    ['an index on a table of the project', 'CREATE INDEX own_quick ON records (id);', /index “own_quick” on “records”/],
    ['an index without own_', 'CREATE TABLE own_a (id TEXT); CREATE INDEX quick ON own_a (id);', /index “quick” on “own_a”/],
    ['dropping an index of the project', 'DROP INDEX records_by_table;', /records_by_table|no such index/],
    ['a trigger', 'CREATE TABLE own_a (id TEXT); CREATE TRIGGER own_t AFTER INSERT ON records BEGIN DELETE FROM own_a; END;', /makes a trigger/],
    ['a view', 'CREATE VIEW own_v AS SELECT id FROM users;', /makes a view/],
    ['a virtual table', 'CREATE VIRTUAL TABLE own_search USING fts5(text);', /makes a virtual table/],
    ['a temporary table', 'CREATE TEMP TABLE own_a (id TEXT);', /sqlite_temp_master/],
    ['a pragma', 'PRAGMA user_version = 99;', /uses PRAGMA user_version/],
    ['the description itself', 'PRAGMA writable_schema = ON;', /uses PRAGMA writable_schema/],
    ['another file', "ATTACH DATABASE ':memory:' AS own_other;", /may not do/],
    ['ending the transaction', 'COMMIT;', /ends a transaction/],
    ['a foreign key into the project', 'CREATE TABLE own_a (user_id TEXT REFERENCES users(id));', /foreign key from “own_a” to “users”/],
    ['AUTOINCREMENT', 'CREATE TABLE own_a (id INTEGER PRIMARY KEY AUTOINCREMENT);', /sqlite_sequence|AUTOINCREMENT/],
    ['the counters of the project', "UPDATE sqlite_sequence SET seq = 0;", /doesn't begin with “own_”/],
    ['broken references', "CREATE TABLE own_a (id TEXT PRIMARY KEY); CREATE TABLE own_b (a TEXT REFERENCES own_a(id)); INSERT INTO own_b VALUES ('nobody');", /broken references/],
    ['a mistake', 'CREATE TABLE own_a (id TEXT); SELEKT 1;', /failed: .*SELEKT/],
  ])('refuse %s, and leave nothing behind', (_, sql, reason) => {
    const db = database();
    db.exec("INSERT INTO audit_log (at, action) VALUES ('t', 'signIn')");
    const before = structure(db);
    expect(() => runOwnSteps(db, [{ name: 'wrong', sql }])).toThrow(reason);
    expect([structure(db), ran(db), db.isTransaction]).toEqual([before, [], false]);
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    // The check is over: the program itself may write everywhere.
    db.exec("INSERT INTO settings (key, value) VALUES ('after', '1')");
    runOwnSteps(db, [ORDERS]);
  });

  it('keep what ran before a step that fails, and go on from there', () => {
    const db = database();
    const broken = { name: 'broken', sql: 'CREATE TABLE own_half (id TEXT); INSERT INTO nowhere VALUES (1);' };
    expect(() => runOwnSteps(db, [ORDERS, broken])).toThrow(/own step “broken” failed/);
    expect(ran(db)).toEqual(['orders']);
    runOwnSteps(db, [ORDERS, { name: 'broken', sql: 'CREATE TABLE own_half (id TEXT);' }]);
    expect(ran(db)).toEqual(['orders', 'broken']);
  });

  it('refuse one that was changed after it ran, names that no table should hold, and the same name twice', () => {
    const db = database();
    runOwnSteps(db, [ORDERS]);
    const next = { name: 'next', sql: 'CREATE TABLE own_next (id TEXT);' };
    expect(() => runOwnSteps(db, [next, { ...ORDERS, sql: `${ORDERS.sql} CREATE TABLE own_more (id TEXT);` }])).toThrow(/“orders” was changed after it had run/);
    expect(ran(db)).toEqual(['orders']);
    for (const name of ['', '14', 'my step', "a'b"]) expect(() => runOwnSteps(db, [{ ...next, name }])).toThrow(/can't be the name/);
    expect(() => runOwnSteps(db, [next, next])).toThrow(/Two own steps/);
  });

  it('stay when a program without them opens the database, and that program goes on', () => {
    const file = join(dataFolder(), 'own.db');
    const first = database(file);
    runOwnSteps(first, [ORDERS]);
    first.exec("INSERT INTO own_orders (id, record_id) VALUES ('o1', 'recInvented')");
    first.close();
    const second = database(file);
    runOwnSteps(second, []);
    runOwnSteps(second, [{ name: 'another', sql: 'CREATE TABLE own_other (id TEXT);' }]);
    // A later step of the project runs as if the own ones weren't there.
    migrate(second, [...migrations, { version: 99, name: 'later', sql: 'CREATE TABLE later (id TEXT);' }]);
    expect([all(second, 'SELECT id FROM own_orders'), ran(second)]).toEqual([[{ id: 'o1' }], ['orders', 'another']]);
    second.close();
    // What the project itself doesn't know is refused as before.
    expect(() => openDatabase(file)).toThrow(/Install the newer program/);
  });
});

describe('the project', () => {
  it('leaves names with own_ to others, and a database without own steps has no trace of them', () => {
    const db = database();
    runOwnSteps(db, []);
    expect(all(db, "SELECT name FROM sqlite_schema WHERE name LIKE 'own\\_%' ESCAPE '\\' OR name LIKE '%own_steps%'")).toEqual(ownSteps.length === 0 ? [] : expect.anything());
  });
});
