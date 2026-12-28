/** Programs with an AI: which tokens may write scripts, what they are told about a base, and which tokens they used. */
export const ai = /* sql */ `
ALTER TABLE api_tokens ADD COLUMN can_write_scripts INTEGER NOT NULL DEFAULT 0 CHECK (can_write_scripts IN (0, 1));
CREATE TABLE base_ai_instructions (base_id TEXT PRIMARY KEY REFERENCES bases(id) ON DELETE CASCADE, text TEXT NOT NULL) STRICT;
-- The token has no reference: who was connected is still known after it was removed. That is why its name stands here too.
CREATE TABLE ai_connections (
  token_id TEXT PRIMARY KEY, token_name TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), program TEXT, last_at TEXT NOT NULL
) STRICT;
CREATE TABLE ai_calls (token_id TEXT NOT NULL REFERENCES ai_connections(token_id) ON DELETE CASCADE, day TEXT NOT NULL, calls INTEGER NOT NULL, PRIMARY KEY (token_id, day)) STRICT, WITHOUT ROWID;
`;
