import { describe, expect, it } from 'vitest';
import { inTransaction, migrate, openDatabase } from '../src/db/open.ts';

describe('database', () => {
  it('creates every table, twice without harm, with working references', () => {
    const db = openDatabase(':memory:');
    migrate(db);
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 26 });
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
    // A misspelled REFERENCES only shows when something is written, so prepare a delete on every table.
    for (const { name } of tables) expect(() => db.prepare(`DELETE FROM "${String(name)}"`)).not.toThrow();
    expect(tables.length).toBeGreaterThan(35);
  });
  it('keeps the audit log append-only', () => {
    const db = openDatabase(':memory:');
    db.exec("INSERT INTO audit_log (at, action) VALUES ('2026-12-25T00:00:00Z', 'signIn')");
    expect(() => db.exec("UPDATE audit_log SET action = 'x'")).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM audit_log')).toThrow(/append-only/);
  });
  it('allows one setup row, so there is one first admin', () => {
    const db = openDatabase(':memory:');
    db.exec("INSERT INTO setup (id, code_hash) VALUES (1, 'h')");
    expect(() => db.exec("INSERT INTO setup (id, code_hash) VALUES (2, 'h')")).toThrow();
  });
  it('rolls back everything when one part fails and refuses to wait inside', () => {
    const db = openDatabase(':memory:');
    const add = () => db.exec("INSERT INTO settings (key, value) VALUES ('a', '1')");
    expect(() => inTransaction(db, () => { add(); throw new Error('stop'); })).toThrow('stop');
    expect(() => inTransaction(db, async () => { add(); })).toThrow(/cannot wait/);
    expect(db.prepare('SELECT count(*) AS n FROM settings').get()).toEqual({ n: 0 });
  });
  it('keeps child rows when a later migration rebuilds a table, and refuses a newer database', () => {
    const db = openDatabase(':memory:');
    db.exec(`INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES ('usr1', 'a@example.com', 'A', 'h', 'active', 't');
      INSERT INTO groups (id, name, created_at) VALUES ('grp1', 'G', 't'); INSERT INTO group_members VALUES ('grp1', 'usr1');`);
    const rebuild = 'CREATE TABLE g2 (id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at TEXT NOT NULL) STRICT; INSERT INTO g2 SELECT * FROM groups; DROP TABLE groups; ALTER TABLE g2 RENAME TO groups;';
    migrate(db, [{ version: Number(db.prepare('PRAGMA user_version').get()?.['user_version']) + 1, name: 'rebuild', sql: rebuild }]);
    expect(db.prepare('SELECT count(*) AS n FROM group_members').get()).toEqual({ n: 1 });
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
    expect(() => migrate(db)).toThrow(/Install the newer program/);
  });
  it('allows a removed email address to be used again, but not an active one', () => {
    const db = openDatabase(':memory:');
    const add = (id: string, status: string) => db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, 'a@example.com', 'A', 'h', ?, 't')").run(id, status);
    add('usr1', 'removed');
    add('usr2', 'active');
    expect(() => add('usr3', 'suspended')).toThrow(/UNIQUE/);
  });
  it('orders runs, ties them to a stored version and can mark a script as started', () => {
    const db = openDatabase(':memory:');
    db.exec(`INSERT INTO workspaces (id, name, position, created_at) VALUES ('wsp1', 'W', 1, 't');
      INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES ('app1', 'wsp1', 'B', 'UTC', 1, 't');
      INSERT INTO automations (id, base_id, name, draft, state, position, created_at) VALUES ('wfl1', 'app1', 'A', '{}', 'on', 1, 't');
      INSERT INTO automation_versions VALUES ('wfl1', 1, '{}', 'published', NULL, 't');`);
    const run = (id: string, version: number, key: string) => db.prepare("INSERT INTO runs (id, automation_id, version, start_key, trigger_data, cause, status, queued_at) VALUES (?, 'wfl1', ?, ?, '{}', '{}', 'queued', 't')").run(id, version, key);
    run('runB', 1, 'event:1');
    run('runA', 1, 'event:2');
    expect(db.prepare('SELECT id FROM runs ORDER BY seq').all().map((row) => row['id'])).toEqual(['runB', 'runA']);
    expect(() => run('runC', 1, 'event:2')).toThrow(/UNIQUE/);
    expect(() => run('runD', 99, 'event:3')).toThrow(/FOREIGN KEY/);
    const step = (path: string, status: string, end: string | null) => db.prepare("INSERT INTO run_steps (run_id, path, step_id, position, status, started_at, finished_at) VALUES ('runA', ?, 'stp1', 1, ?, 't', ?)").run(path, status, end);
    step('stp1', 'running', null);
    expect(() => step('stp2', 'succeeded', null)).toThrow(/CHECK/);
  });
  it('allows one rule for everyone per table', () => {
    const db = openDatabase(':memory:');
    db.exec("PRAGMA foreign_keys = OFF");
    const add = (id: string, principal: string) => db.prepare("INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, 'everyone', ?, 'tbl1', '\"none\"')").run(id, principal);
    add('rul1', '');
    expect(() => add('rul2', 'x')).toThrow(/CHECK/);
    expect(() => add('rul3', '')).toThrow(/UNIQUE/);
  });
});
