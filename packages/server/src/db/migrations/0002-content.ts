/** Workspaces to records, plus everything attached to a record. deleted_at means: in the trash. */
export const content = /* sql */ `
CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT) STRICT;
CREATE TABLE bases (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL, time_zone TEXT NOT NULL,
  position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX bases_workspace ON bases(workspace_id);
CREATE TABLE tables (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  primary_field_id TEXT, next_number INTEGER NOT NULL DEFAULT 1, position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX tables_base ON tables(base_id);
CREATE TABLE fields (
  id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL, options TEXT NOT NULL CHECK (json_valid(options)), position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT,
  -- The last event before its type or options changed. Older ones hold values that came from somewhere else.
  defined_after INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX fields_table ON fields(table_id);
CREATE UNIQUE INDEX fields_name ON fields(table_id, name COLLATE NOCASE) WHERE deleted_at IS NULL;

CREATE TABLE views (
  id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id), name TEXT NOT NULL, type TEXT NOT NULL,
  config TEXT NOT NULL CHECK (json_valid(config)), owner_id TEXT REFERENCES users(id), locked INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX views_table ON views(table_id);

-- cells: stored values. computed: results of formulas, rollups, lookups and counts. Links are in their own table.
CREATE TABLE records (
  id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id), number INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
  cells TEXT NOT NULL CHECK (json_valid(cells)), computed TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(computed)),
  created_at TEXT NOT NULL, created_by TEXT, modified_at TEXT NOT NULL, modified_by TEXT,
  -- Field ID to time, only for fields a formula asks about with LAST_MODIFIED_TIME({field}).
  edited_at TEXT CHECK (edited_at IS NULL OR json_valid(edited_at)), deleted_at TEXT,
  UNIQUE (table_id, number)
) STRICT;
CREATE INDEX records_trash ON records(table_id, deleted_at) WHERE deleted_at IS NOT NULL;
-- One row per link. link_field_id is always the field with side "from"; its reverse field uses the same rows.
-- The data layer writes links in one function only, which translates the side.
CREATE TABLE links (
  link_field_id TEXT NOT NULL REFERENCES fields(id) ON DELETE CASCADE, from_record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  to_record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, from_position REAL NOT NULL, to_position REAL NOT NULL,
  PRIMARY KEY (link_field_id, from_record_id, to_record_id)
) STRICT, WITHOUT ROWID;
-- Both start with the record, so that removing a record for good finds its links at once. The position is there for the last one of a record with thousands.
CREATE INDEX links_reverse ON links(to_record_id, link_field_id, to_position);
CREATE INDEX links_from ON links(from_record_id, link_field_id, from_position);

-- The file is in the data folder under storage_name, which is random and not derived from the ID.
-- record_id NULL: uploaded before its record exists, waiting to be saved with it. uploaded_by: a user, or the form link it came through.
-- unused_since: when the hourly job first found that the cell doesn't name the file any more.
CREATE TABLE attachments (
  id TEXT PRIMARY KEY, record_id TEXT REFERENCES records(id) ON DELETE CASCADE, field_id TEXT NOT NULL REFERENCES fields(id) ON DELETE CASCADE,
  storage_name TEXT NOT NULL UNIQUE, filename TEXT NOT NULL, media_type TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL,
  uploaded_by TEXT, uploaded_at TEXT NOT NULL, unused_since TEXT
) STRICT;
CREATE INDEX attachments_record ON attachments(record_id, field_id);
CREATE INDEX attachments_waiting ON attachments(uploaded_by) WHERE record_id IS NULL;
CREATE INDEX attachments_by_link ON attachments(uploaded_at) WHERE uploaded_by GLOB 'fln*';
CREATE TABLE comments (
  id TEXT PRIMARY KEY, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, reply_to TEXT REFERENCES comments(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id), text TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX comments_record ON comments(record_id, created_at, id);
CREATE INDEX comments_replies ON comments(reply_to);
CREATE TABLE reactions (
  comment_id TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id), emoji TEXT NOT NULL,
  created_at TEXT NOT NULL, PRIMARY KEY (comment_id, user_id, emoji)
) STRICT, WITHOUT ROWID;

-- Written in the same transaction as the change. Automations, live updates and record history read from here.
CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL,
  base_id TEXT NOT NULL, table_id TEXT NOT NULL, record_id TEXT NOT NULL, revision INTEGER NOT NULL,
  changes TEXT NOT NULL CHECK (json_valid(changes)),
  -- Only for tables with an active automation, and emptied once the matcher has passed.
  after TEXT CHECK (after IS NULL OR json_valid(after)), link_names TEXT CHECK (link_names IS NULL OR json_valid(link_names)),
  subject TEXT CHECK (subject IS NULL OR json_valid(subject)), cause TEXT NOT NULL CHECK (json_valid(cause))
) STRICT;
CREATE INDEX events_record ON events(record_id, seq);
CREATE INDEX events_to_empty ON events(seq) WHERE after IS NOT NULL;
CREATE INDEX events_age ON events(at);
CREATE INDEX events_clicks ON events(record_id, seq) WHERE kind = 'buttonClicked';

-- Interfaces
CREATE TABLE interfaces (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  position REAL NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE TABLE pages (
  id TEXT PRIMARY KEY, interface_id TEXT NOT NULL REFERENCES interfaces(id), name TEXT NOT NULL, position REAL NOT NULL,
  draft TEXT NOT NULL CHECK (json_valid(draft)), revision INTEGER NOT NULL DEFAULT 1, published TEXT CHECK (published IS NULL OR json_valid(published)),
  published_at TEXT, published_by TEXT, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX pages_interface ON pages(interface_id);
-- A link shows the form as it was when someone with form.publishLink published it, not later edits.
CREATE TABLE form_links (
  id TEXT PRIMARY KEY, form_id TEXT NOT NULL, form TEXT NOT NULL CHECK (json_valid(form)), published_at TEXT NOT NULL, secret_hash TEXT NOT NULL UNIQUE, published_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', is_on INTEGER NOT NULL DEFAULT 1 CHECK (is_on IN (0, 1)), expires_at TEXT,
  most_answers INTEGER, answers INTEGER NOT NULL DEFAULT 0
) STRICT;
-- The file is in the folder for exports under storage_name. field_ids and rights: what the file was made from and what the person was allowed
-- to see of it. door: the page it was made through, as in the address, empty for the base. It is only handed out while that is still the same. record_count and size are set when it is ready, problem when it has failed.
CREATE TABLE exports (
  id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES tables(id), view_id TEXT, user_id TEXT NOT NULL REFERENCES users(id),
  filename TEXT NOT NULL, storage_name TEXT UNIQUE, status TEXT NOT NULL CHECK (status IN ('running', 'ready', 'failed')), problem TEXT,
  record_count INTEGER, size INTEGER, field_ids TEXT NOT NULL CHECK (json_valid(field_ids)), rights TEXT NOT NULL,
  door TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
  CHECK ((status = 'ready') = (storage_name IS NOT NULL)), CHECK ((status = 'failed') = (problem IS NOT NULL))
) STRICT;
CREATE INDEX exports_expired ON exports(expires_at);
`;
