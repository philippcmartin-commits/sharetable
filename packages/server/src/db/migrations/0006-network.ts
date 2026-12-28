/** Who reaches the server, and the authority that signs its certificates. The rules are in docs/decisions/018-moving-backup-installing.md. */
export const network = /* sql */ `
-- names: the host names the authority may sign, as JSON. Without a row the server answers this computer only.
CREATE TABLE network (
  id INTEGER PRIMARY KEY CHECK (id = 1), door TEXT NOT NULL CHECK (json_valid(door)),
  authority TEXT, authority_key_encrypted TEXT, names TEXT CHECK (names IS NULL OR json_valid(names)),
  CHECK ((authority IS NULL) = (authority_key_encrypted IS NULL) AND (authority IS NULL) = (names IS NULL))
) STRICT;
`;
