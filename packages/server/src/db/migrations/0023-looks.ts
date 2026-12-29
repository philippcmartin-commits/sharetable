/** How forms, interfaces and bases look, and the pictures for that (decision 037). A form keeps its look in its own settings. */
export const looks = `
  -- JSON, see baseLookSchema and interfaceLookSchema. NULL: as the app looks.
  ALTER TABLE bases ADD COLUMN look TEXT;
  ALTER TABLE interfaces ADD COLUMN look TEXT;
  -- Where the list of its pages is. NULL: at the side in the app, on top by link.
  ALTER TABLE interfaces ADD COLUMN navigation TEXT CHECK (navigation IN ('side', 'top', 'hidden'));

  -- One belongs to the base, so several looks can have the same. The content is where attachments are.
  CREATE TABLE pictures (
    id TEXT PRIMARY KEY,
    base_id TEXT NOT NULL REFERENCES bases(id) ON DELETE CASCADE,
    storage_name TEXT NOT NULL UNIQUE,
    media_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    uploaded_by TEXT,
    uploaded_at TEXT NOT NULL,
    -- NULL: a look has it. Until the first one does, the time of the upload.
    unused_since TEXT,
    was_used INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX pictures_base ON pictures (base_id);
`;
