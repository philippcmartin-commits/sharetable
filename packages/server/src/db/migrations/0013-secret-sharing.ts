/** Who may use a secret in scripts, and which scripts were allowed to (decision 024). Until now everybody who writes scripts in the base could use all of them, so that stays. */
export const secretSharing = /* sql */ `
-- maker: only whoever made it. chosen: also the people and groups in secret_shares. everybody: who may write scripts in the base.
ALTER TABLE secrets ADD COLUMN shared TEXT NOT NULL DEFAULT 'everybody' CHECK (shared IN ('maker', 'chosen', 'everybody'));
CREATE TABLE secret_shares (
  secret_id TEXT NOT NULL REFERENCES secrets(id) ON DELETE CASCADE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, group_id TEXT REFERENCES groups(id) ON DELETE CASCADE,
  CHECK ((user_id IS NULL) <> (group_id IS NULL)), UNIQUE (secret_id, user_id), UNIQUE (secret_id, group_id)
) STRICT;
CREATE INDEX secret_shares_user ON secret_shares(user_id);
CREATE INDEX secret_shares_group ON secret_shares(group_id);

-- A script gets a secret only with a row here. By ID, so that a new secret under an old name isn't handed to whatever still names it.
-- version: NULL is the draft. A version takes over what the draft has when it is saved.
CREATE TABLE secret_uses (
  automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE, version INTEGER, step_id TEXT NOT NULL, secret_id TEXT NOT NULL REFERENCES secrets(id) ON DELETE CASCADE,
  allowed_by TEXT REFERENCES users(id), allowed_at TEXT NOT NULL,
  UNIQUE (automation_id, version, step_id, secret_id), FOREIGN KEY (automation_id, version) REFERENCES automation_versions(automation_id, version) ON DELETE CASCADE
) STRICT;
CREATE INDEX secret_uses_secret ON secret_uses(secret_id);

-- What names a secret now goes on working.
INSERT INTO secret_uses (automation_id, version, step_id, secret_id, allowed_by, allowed_at)
  WITH texts AS (
    SELECT id AS automation_id, base_id, NULL AS version, draft AS text, changed_by AS by, created_at AS at FROM automations WHERE instr(draft, '"secretNames"') > 0
    UNION ALL
    SELECT v.automation_id, a.base_id, v.version, v.definition, v.created_by, v.created_at FROM automation_versions v JOIN automations a ON a.id = v.automation_id WHERE instr(v.definition, '"secretNames"') > 0
  ), scripts AS (
    SELECT t.automation_id, t.base_id, t.version, t.by, t.at, json_extract(step.value, '$.id') AS step_id, step.value AS script
    FROM texts t, json_tree(t.text) step WHERE step.type = 'object' AND json_extract(step.value, '$.type') = 'runScript' AND json_type(step.value, '$.secretNames') = 'array'
  )
  SELECT DISTINCT s.automation_id, s.version, s.step_id, secrets.id, (SELECT id FROM users WHERE id = s.by), s.at
  FROM scripts s, json_each(s.script, '$.secretNames') name JOIN secrets ON secrets.base_id = s.base_id AND name.type = 'text' AND secrets.name = name.value COLLATE BINARY
  WHERE typeof(s.step_id) = 'text';
`;
