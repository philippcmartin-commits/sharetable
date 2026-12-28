/** Extensions (decision 021): written in a workspace, placed on pages (in their settings) and in bases. */
export const extensions = /* sql */ `
-- files: the draft, path to text. revision: goes up with each saved draft.
CREATE TABLE extensions (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  files TEXT NOT NULL CHECK (json_valid(files)), revision INTEGER NOT NULL DEFAULT 1, changed_by TEXT REFERENCES users(id), changed_at TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX extensions_workspace ON extensions(workspace_id);
-- code and css: what files were translated to. manifest: extension.json as it was checked.
CREATE TABLE extension_versions (
  extension_id TEXT NOT NULL REFERENCES extensions(id) ON DELETE CASCADE, version INTEGER NOT NULL, files TEXT NOT NULL CHECK (json_valid(files)),
  code TEXT NOT NULL, css TEXT NOT NULL, manifest TEXT NOT NULL CHECK (json_valid(manifest)), note TEXT NOT NULL DEFAULT '', published_by TEXT REFERENCES users(id), published_at TEXT NOT NULL,
  PRIMARY KEY (extension_id, version)
) STRICT;
-- Whoever has read a version can rely on it.
CREATE TRIGGER extension_versions_stay BEFORE UPDATE ON extension_versions BEGIN SELECT RAISE(ABORT, 'a published version never changes'); END;
-- config: extensionUseSchema. The extension in it can be gone or in another workspace, and then the place is empty.
CREATE TABLE extension_places (
  id TEXT PRIMARY KEY, base_id TEXT NOT NULL REFERENCES bases(id), name TEXT NOT NULL, position REAL NOT NULL, config TEXT NOT NULL CHECK (json_valid(config)),
  revision INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, deleted_at TEXT
) STRICT;
CREATE INDEX extension_places_base ON extension_places(base_id);
`;
