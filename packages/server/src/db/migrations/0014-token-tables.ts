/** Single tables that a token may use, and what it may do there (decision 026). Tokens from before have none and keep the bases they have. */
export const tokenTables = /* sql */ `
-- The base of such a table is not in api_token_bases, which means "all its tables". A row that goes with its table leaves the token with less.
CREATE TABLE api_token_tables (
  token_id TEXT NOT NULL REFERENCES api_tokens(id) ON DELETE CASCADE, table_id TEXT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  -- A list like ["read","create"], with the names of TOKEN_RIGHTS.
  rights TEXT NOT NULL CHECK (json_valid(rights) AND json_type(rights) = 'array'),
  PRIMARY KEY (token_id, table_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX api_token_tables_table ON api_token_tables(table_id);
`;
