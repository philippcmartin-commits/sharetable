/** Accounts, groups, access rules, tokens, audit log. Secrets are stored as hashes; the column name says so. */
export const accounts = /* sql */ `
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;

-- One row at most. used_at is set in the same transaction that creates the first admin.
CREATE TABLE setup (id INTEGER PRIMARY KEY CHECK (id = 1), code_hash TEXT NOT NULL, used_at TEXT) STRICT;

CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL COLLATE NOCASE, name TEXT NOT NULL,
  password_hash TEXT NOT NULL, totp_secret_encrypted TEXT, totp_last_step INTEGER,
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended', 'removed')),
  created_at TEXT NOT NULL
) STRICT;
-- Someone who left can be invited again and gets a new account. Removing deletes grants, memberships, sessions and tokens.
CREATE UNIQUE INDEX users_email ON users(email) WHERE status <> 'removed';
CREATE TABLE recovery_codes (user_id TEXT NOT NULL REFERENCES users(id), code_hash TEXT NOT NULL, used_at TEXT, PRIMARY KEY (user_id, code_hash)) STRICT;
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), secret_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL, last_used_at TEXT NOT NULL, expires_at TEXT NOT NULL, confirmed_at TEXT, address TEXT, device TEXT,
  -- Secret of an authenticator app that is being set up in this session and not confirmed yet.
  totp_pending_encrypted TEXT,
  view_as_user_id TEXT, view_as_base_id TEXT, CHECK ((view_as_user_id IS NULL) = (view_as_base_id IS NULL))
) STRICT;
CREATE INDEX sessions_user ON sessions(user_id);
-- A browser that has signed in before has its own slow-down, so strangers who guess can't keep the real person out.
CREATE TABLE known_devices (
  secret_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, last_used_at TEXT NOT NULL
) STRICT;
CREATE INDEX known_devices_user ON known_devices(user_id);
-- Invites and password reset links. A link works once. created_by is empty when it was made on the server machine.
CREATE TABLE account_links (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('invite', 'reset')), secret_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL COLLATE NOCASE, user_id TEXT REFERENCES users(id), group_ids TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(group_ids)),
  created_by TEXT REFERENCES users(id), created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT,
  CHECK (kind = 'reset' OR created_by IS NOT NULL), CHECK ((kind = 'reset') = (user_id IS NOT NULL))
) STRICT;
-- Survives a restart, so restarting does not reset the slow-down.
CREATE TABLE rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, window_started_at TEXT NOT NULL, blocked_until TEXT) STRICT;

CREATE TABLE groups (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_at TEXT NOT NULL) STRICT;
CREATE TABLE group_members (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX group_members_user ON group_members(user_id);

CREATE TABLE custom_roles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 99),
  permissions TEXT NOT NULL CHECK (json_valid(permissions))
) STRICT;
-- role is a built-in name or the ID of a custom role.
CREATE TABLE role_grants (
  id TEXT PRIMARY KEY, principal_type TEXT NOT NULL CHECK (principal_type IN ('user', 'group')), principal_id TEXT NOT NULL,
  scope_level TEXT NOT NULL CHECK (scope_level IN ('workspace', 'base', 'table', 'interface')), scope_id TEXT NOT NULL,
  role TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL,
  UNIQUE (principal_type, principal_id, scope_level, scope_id)
) STRICT;
CREATE INDEX role_grants_scope ON role_grants(scope_level, scope_id);
-- export, token.create and so on. users.manage and settings.manage apply to the installation and have an empty scope_id.
CREATE TABLE separate_grants (
  id TEXT PRIMARY KEY, principal_type TEXT NOT NULL CHECK (principal_type IN ('user', 'group')), principal_id TEXT NOT NULL,
  scope_level TEXT NOT NULL CHECK (scope_level IN ('installation', 'workspace', 'base', 'table', 'interface')), scope_id TEXT NOT NULL,
  permission TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL,
  CHECK ((scope_level = 'installation') = (permission IN ('users.manage', 'settings.manage'))), CHECK ((scope_level = 'installation') = (scope_id = '')),
  UNIQUE (principal_type, principal_id, scope_level, scope_id, permission)
) STRICT;
CREATE TABLE field_rules (
  id TEXT PRIMARY KEY, principal_type TEXT NOT NULL CHECK (principal_type IN ('user', 'group', 'role', 'everyone')), principal_id TEXT NOT NULL,
  field_id TEXT NOT NULL REFERENCES fields(id) ON DELETE CASCADE, access TEXT NOT NULL CHECK (access IN ('hidden', 'readOnly', 'editable')),
  CHECK ((principal_type = 'everyone') = (principal_id = '')),
  UNIQUE (principal_type, principal_id, field_id)
) STRICT;
CREATE TABLE record_rules (
  id TEXT PRIMARY KEY, principal_type TEXT NOT NULL CHECK (principal_type IN ('user', 'group', 'role', 'everyone')), principal_id TEXT NOT NULL,
  table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  -- "all", "none" or a filter. A condition on a field that no longer exists matches nothing.
  records TEXT NOT NULL CHECK (json_valid(records)),
  CHECK ((principal_type = 'everyone') = (principal_id = '')),
  UNIQUE (principal_type, principal_id, table_id)
) STRICT;

CREATE TABLE api_tokens (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, secret_hash TEXT NOT NULL UNIQUE,
  can_write INTEGER NOT NULL CHECK (can_write IN (0, 1)), created_at TEXT NOT NULL, expires_at TEXT, last_used_at TEXT
) STRICT;
CREATE TABLE api_token_bases (
  token_id TEXT NOT NULL REFERENCES api_tokens(id) ON DELETE CASCADE, base_id TEXT NOT NULL REFERENCES bases(id) ON DELETE CASCADE,
  PRIMARY KEY (token_id, base_id)
) STRICT, WITHOUT ROWID;
-- owner_id is a user or a token. answer has IDs only: a repeated request reads the records again, with the rights of that moment.
CREATE TABLE idempotency_keys (
  owner_id TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL, answer TEXT NOT NULL CHECK (json_valid(answer)), created_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, key)
) STRICT, WITHOUT ROWID;
CREATE INDEX idempotency_keys_age ON idempotency_keys(created_at);

CREATE TABLE audit_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL, target_id TEXT, address TEXT,
  details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details))
) STRICT;
CREATE INDEX audit_log_user ON audit_log(user_id, seq);
CREATE INDEX audit_log_target ON audit_log(target_id, seq);
CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
`;
