import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { migrations } from '../../src/db/migrations/index.ts';
import { migrate } from '../../src/db/open.ts';

it('step 17 keeps the mails from before, their order and the number of the next one', () => {
  // Not `openDatabase`, which brings it up to date at once.
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = OFF');
  for (const { sql } of migrations.filter(({ version }) => version < 17)) db.exec(sql);
  db.exec('PRAGMA user_version = 16');
  db.exec(`INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES ('usr1', 'ada@example.com', 'Ada', 'x', 'active', 't');
    INSERT INTO mails (seq, id, user_id, kind, state, tries, problem, code, created_at, next_try_at) VALUES (4, 'mai4', 'usr1', 'daily', 'failed', 7, 'cannotConnect', 421, 't4', NULL), (9, 'mai9', 'usr1', 'atOnce', 'waiting', 1, 'tooSlow', NULL, 't9', 't10');
    INSERT INTO account_links (id, kind, secret_hash, email, group_ids, created_by, created_at, expires_at) VALUES ('inv1', 'invite', 'h', 'eve@example.com', '[]', 'usr1', 't', 't')`);
  const before = db.prepare('SELECT seq, id, user_id, kind, state, tries, problem, code, created_at, next_try_at FROM mails ORDER BY seq').all();
  migrate(db);
  expect(db.prepare('SELECT seq, id, user_id, kind, state, tries, problem, code, created_at, next_try_at FROM mails ORDER BY seq').all()).toEqual(before);
  expect({ ...db.prepare('SELECT mail_secret_hash, by_self FROM account_links').get() }).toEqual({ mail_secret_hash: null, by_self: 0 });
  db.exec("INSERT INTO mails (id, link_id, kind, state, created_at, next_try_at) VALUES ('mai10', 'inv1', 'invite', 'waiting', 't', 't')");
  expect(db.prepare("SELECT seq FROM mails WHERE id = 'mai10'").get()?.['seq']).toBe(10);
  // A mail with a link that says nothing of its link or its person must not exist.
  for (const wrong of ["('m1', NULL, 'invite')", "('m2', NULL, 'forgotten')", "('m3', 'usr1', 'newPassword')"]) {
    expect(() => { db.exec(`INSERT INTO mails (id, user_id, kind, state, created_at, next_try_at) SELECT a, b, c, 'waiting', 't', 't' FROM (SELECT column1 AS a, column2 AS b, column3 AS c FROM (VALUES ${wrong}))`); }, wrong).toThrow(/CHECK/);
  }
  db.close();
});
