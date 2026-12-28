/** Names of a copy that are linked to a table of its own base (decision 020). */
export const syncNames = /* sql */ `
-- field_id: the link that belongs to the base of the copy. names_field_id: the synced field whose names it follows. Both are fields of the copy.
CREATE TABLE sync_names (
  field_id TEXT PRIMARY KEY REFERENCES fields(id) ON DELETE CASCADE, sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE,
  names_field_id TEXT NOT NULL REFERENCES fields(id) ON DELETE CASCADE, table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  -- Names that the table doesn't have get a record there.
  makes INTEGER NOT NULL CHECK (makes IN (0, 1))
) STRICT, WITHOUT ROWID;
CREATE INDEX sync_names_sync ON sync_names(sync_id);

-- What each linked record of the source (source_id) stands for here. By record and not by name, so that a new name moves no link.
CREATE TABLE sync_names_targets (
  field_id TEXT NOT NULL REFERENCES sync_names(field_id) ON DELETE CASCADE, source_id TEXT NOT NULL,
  -- As it was the last time.
  name TEXT NOT NULL,
  -- NULL: none, or the one it had is deleted. made: the sync made it, so it may rename it.
  target_id TEXT, made INTEGER NOT NULL DEFAULT 0 CHECK (made IN (0, 1)),
  -- Somebody deleted the record here. No other one is made.
  closed INTEGER NOT NULL DEFAULT 0 CHECK (closed IN (0, 1)),
  -- Several records here have this name.
  shared INTEGER NOT NULL DEFAULT 0 CHECK (shared IN (0, 1)),
  PRIMARY KEY (field_id, source_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX sync_names_targets_name ON sync_names_targets(field_id, name);
CREATE INDEX sync_names_targets_target ON sync_names_targets(field_id, target_id);

-- What the sync did about each name in each record of the copy.
CREATE TABLE sync_names_links (
  field_id TEXT NOT NULL REFERENCES sync_names(field_id) ON DELETE CASCADE, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE, source_id TEXT NOT NULL,
  target_id TEXT,
  -- own: the sync made the link and takes it away with the name. before: it was there already. removed: somebody took it away, and it stays away.
  -- taken: the record there takes only one link, and another record has it.
  mark TEXT NOT NULL CHECK (mark IN ('own', 'before', 'removed', 'taken')),
  PRIMARY KEY (field_id, record_id, source_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX sync_names_links_source ON sync_names_links(field_id, source_id);
CREATE INDEX sync_names_links_record ON sync_names_links(record_id);

-- The name of each record in the tables that names are linked to, as the sync knows it. So one name is found without reading a table, and a change says which name it was before.
CREATE TABLE sync_names_records (
  sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE, record_id TEXT NOT NULL REFERENCES records(id) ON DELETE CASCADE,
  table_id TEXT NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (sync_id, record_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX sync_names_records_name ON sync_names_records(sync_id, table_id, name);
CREATE INDEX sync_names_records_record ON sync_names_records(record_id);

-- Names to look for again in the records of the copy, or a record there (target_id) that may have room now. at_*: how far that is done. From here the records go into sync_looks, some at a time.
CREATE TABLE sync_names_again (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, sync_id TEXT NOT NULL REFERENCES syncs(id) ON DELETE CASCADE, table_id TEXT NOT NULL,
  name TEXT, target_id TEXT, cause TEXT NOT NULL,
  at_link TEXT NOT NULL DEFAULT '', at_source TEXT NOT NULL DEFAULT '', at_record TEXT NOT NULL DEFAULT '',
  CHECK ((name IS NULL) <> (target_id IS NULL))
) STRICT;
CREATE INDEX sync_names_again_sync ON sync_names_again(sync_id, seq);
CREATE INDEX sync_looks_record ON sync_looks(sync_id, record_id);

ALTER TABLE syncs ADD COLUMN names_seq INTEGER NOT NULL DEFAULT 0;
-- Of a change up to this event nobody counts any more through how many syncs it came, because somebody let the sync go on since.
ALTER TABLE syncs ADD COLUMN counts_from INTEGER NOT NULL DEFAULT 0;
`;
