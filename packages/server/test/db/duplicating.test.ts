import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { migrations } from '../../src/db/migrations/index.ts';
import { migrate } from '../../src/db/open.ts';

it('the migration for copies keeps every move and its place in the list', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations.filter(({ version }) => version < 10));
  const add = db.prepare(`INSERT INTO moves (seq, id, kind, workspace_id, user_id, name, status, problem, base_id, snapshot_id, started_at, finished_at)
    VALUES (?, ?, ?, 'wspA', 'usrA', 'Work', ?, ?, 'appA', ?, '2026-01-01', '2026-01-02')`);
  add.run(3, 'movA', 'snapshot', 'ready', null, 'snpA');
  add.run(7, 'movB', 'export', 'failed', 'noSpace', null);
  const before = db.prepare('SELECT * FROM moves ORDER BY seq').all();
  migrate(db);
  expect(db.prepare('SELECT * FROM moves ORDER BY seq').all()).toEqual(before.map((row) => ({ ...row, table_id: null })));
  db.exec("INSERT INTO moves (id, kind, workspace_id, name, status, table_id, started_at, finished_at) VALUES ('movC', 'table', 'wspA', 'Copy', 'ready', 'tblA', 't', 't')");
  expect(db.prepare("SELECT seq FROM moves WHERE id = 'movC'").get()).toEqual({ seq: 8 });
  expect(() => { db.exec("INSERT INTO moves (id, kind, workspace_id, name, status, started_at, finished_at) VALUES ('movD', 'other', 'wspA', 'Copy', 'ready', 't', 't')"); }).toThrow(/CHECK/);
  db.close();
});
