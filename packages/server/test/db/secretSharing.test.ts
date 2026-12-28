import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { migrations } from '../../src/db/migrations/index.ts';
import { migrate } from '../../src/db/open.ts';

const script = (id: string, secretNames: unknown, more: object = {}) => ({ id, type: 'runScript', secretNames, ...more });
it('the migration for sharing leaves every secret with everybody, and lets go on what names one now', () => {
  const db = new DatabaseSync(':memory:');
  migrate(db, migrations.filter(({ version }) => version < 13));
  db.exec(`INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES ('usrA', 'a@example.com', 'A', 'h', 'active', 't');
    INSERT INTO workspaces (id, name, position, created_at) VALUES ('wspA', 'W', 0, 't');`);
  for (const base of ['appA', 'appB']) db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, 'wspA', 'B', 'UTC', 0, 't')").run(base);
  const secret = db.prepare("INSERT INTO secrets (id, base_id, name, value_encrypted, created_by, created_at, set_by, set_at) VALUES (?, ?, ?, 'x', 'usrA', 't', 'usrA', 't')");
  for (const [id, base, name] of [['sec1', 'appA', 'ONE'], ['sec2', 'appA', 'TWO'], ['sec3', 'appB', 'ONE']] as const) secret.run(id, base, name);
  const draft = {
    trigger: null,
    steps: [
      { id: 'stp1', type: 'conditional', branches: [{ steps: [{ id: 'stp2', type: 'repeat', steps: [script('stp3', ['ONE', 'ONE', 'one', 'GONE'])] }] }] }, script('stp4', { a: 'ONE' }), script('stp5', [null, 7, 'TWO']),
      // A code that only looks like a step.
      script('stp6', [], { code: '{"id":"stp7","type":"runScript","secretNames":["ONE"]}' }), { id: 'stp8', type: 'createRecord', secretNames: ['ONE'] },
    ],
  };
  db.prepare("INSERT INTO automations (id, base_id, name, draft, state, live_version, position, created_at, changed_by) VALUES ('wflA', 'appA', 'A', ?, 'on', NULL, 0, 't', 'usrA')").run(JSON.stringify(draft));
  db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES ('wflA', 1, ?, 'published', 't')").run(JSON.stringify({ steps: [script('stp3', ['TWO'])] }));
  migrate(db);
  expect(db.prepare('SELECT id, shared FROM secrets ORDER BY id').all()).toEqual(['sec1', 'sec2', 'sec3'].map((id) => ({ id, shared: 'everybody' })));
  expect(db.prepare('SELECT version, step_id, secret_id, allowed_by FROM secret_uses ORDER BY version, step_id').all()).toEqual([
    { version: null, step_id: 'stp3', secret_id: 'sec1', allowed_by: 'usrA' }, { version: null, step_id: 'stp5', secret_id: 'sec2', allowed_by: 'usrA' }, { version: 1, step_id: 'stp3', secret_id: 'sec2', allowed_by: null },
  ]);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  db.close();
});
