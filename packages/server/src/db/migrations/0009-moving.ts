/** Default values of fields, and bases that are packed, unpacked and kept as snapshots. */
export const moving = /* sql */ `
-- What a new record has in this field if nothing is said about it: a FieldDefault. NULL: nothing.
ALTER TABLE fields ADD COLUMN default_value TEXT CHECK (default_value IS NULL OR json_valid(default_value));

-- 1: still being built. It counts as deleted until it is complete, so whatever leaves out the trash leaves it out too. Only the trash itself has to look here.
ALTER TABLE bases ADD COLUMN arriving INTEGER NOT NULL DEFAULT 0 CHECK (arriving = 0 OR (arriving = 1 AND deleted_at IS NOT NULL));
-- A person who never had an account here and is named in this base. Their status is "removed", and they go with the base.
ALTER TABLE users ADD COLUMN came_with TEXT REFERENCES bases(id) ON DELETE CASCADE;
CREATE INDEX users_came_with ON users(came_with) WHERE came_with IS NOT NULL;

-- Snapshots, restores, imports and whole bases as a file, for the person who started them. How far one is stands in memory only. user_id NULL: nobody, it started by itself.
-- base_id: the one it is taken of, or the new one.
CREATE TABLE moves (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('snapshot', 'restore', 'import', 'export')), workspace_id TEXT NOT NULL, user_id TEXT,
  name TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('waiting', 'running', 'ready', 'failed', 'stopped')), problem TEXT, base_id TEXT, snapshot_id TEXT,
  started_at TEXT NOT NULL, finished_at TEXT,
  CHECK ((status = 'failed') = (problem IS NOT NULL)), CHECK ((status IN ('waiting', 'running')) = (finished_at IS NULL))
) STRICT;
CREATE INDEX moves_mine ON moves(user_id, workspace_id, seq);

-- The file is in the folder for snapshots under the ID. A row is there only once the file is complete. No reference to the base: when that is
-- deleted for good, the hourly job removes the file first and then the row.
-- events_seq and structure: how the base was, to find out whether anything changed since.
CREATE TABLE snapshots (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL, name TEXT NOT NULL, reason TEXT NOT NULL CHECK (reason IN ('person', 'daily', 'purge')), taken_by TEXT, taken_at TEXT NOT NULL,
  size INTEGER NOT NULL, table_count INTEGER NOT NULL, record_count INTEGER NOT NULL, events_seq INTEGER NOT NULL, structure TEXT NOT NULL
) STRICT;
CREATE INDEX snapshots_base ON snapshots(base_id, taken_at);
-- Files in the folder for attachments that stay as long as the snapshot is there. size: for the storage, once the attachment itself is gone.
CREATE TABLE snapshot_files (
  snapshot_id TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE, storage_name TEXT NOT NULL, size INTEGER NOT NULL, PRIMARY KEY (snapshot_id, storage_name)
) STRICT, WITHOUT ROWID;
CREATE INDEX snapshot_files_name ON snapshot_files(storage_name, size);

-- Who imported this comment. Its author and time are what the other program or the file said, and nobody here can vouch for them.
ALTER TABLE comments ADD COLUMN brought_by TEXT REFERENCES users(id);

-- What came along and what didn't, for a base that was unpacked.
CREATE TABLE arrival_reports (base_id TEXT PRIMARY KEY REFERENCES bases(id) ON DELETE CASCADE, report TEXT NOT NULL CHECK (json_valid(report))) STRICT;
`;
